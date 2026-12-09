import { GoogleGenAI } from '@google/genai';
import { setTimeout as delay } from 'node:timers/promises';
import { z } from 'zod';
import { ProviderError, type Generate } from './run';
import { AGENT_TIMEOUT_MS } from '../src/planning-limits';

export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
const MAX_REQUESTS = 5;
const TRANSIENT_STATUSES = [500, 502, 503];

export function gemini(key: string, model: string, runSignal: AbortSignal, reportRetry?: (status: number) => void): Generate {
  // The SDK enables its retry wrapper only when retryOptions is supplied.
  const client = new GoogleGenAI({ apiKey: key });
  let requests = 0;
  let retried = false;
  const generate: Generate = async (systemInstruction, input, schema) => {
    const agentSignal = AbortSignal.timeout(AGENT_TIMEOUT_MS);
    const abortSignal = AbortSignal.any([runSignal, agentSignal]);
    if (runSignal.aborted) throw new ProviderError('The planning run reached its time limit. Try a smaller event brief.');
    const { $schema, ...responseJsonSchema } = z.toJSONSchema(schema, {
      io: 'input',
      override: ({ jsonSchema }) => {
        // Bound Gemini's structured generation grammar. Full Zod validation still
        // runs in the orchestrator before an output can reach another agent.
        for (const key of ['minLength', 'maxLength', 'pattern', 'format', 'minimum', 'maximum', 'minItems', 'maxItems']) {
          delete jsonSchema[key];
        }
      },
    });
    const request = {
      model, contents: JSON.stringify(input),
      config: { systemInstruction, responseMimeType: 'application/json', responseJsonSchema, abortSignal,
        maxOutputTokens: 8192 },
    };
    let response;
    while (!response) {
      if (requests >= MAX_REQUESTS) throw new ProviderError('The planning run reached its Gemini request limit.');
      try {
        abortSignal.throwIfAborted();
        requests++;
        response = await client.models.generateContent(request);
      } catch (error) {
        if (runSignal.aborted) throw new ProviderError('The planning run reached its time limit. Try a smaller event brief.');
        if (agentSignal.aborted) throw new ProviderError('Gemini did not respond within 45 seconds for this agent. Try again, or check the configured GEMINI_MODEL if this keeps happening.');
        const status = (error as { status?: number })?.status;
        // After request four, the last call may be needed for the independent re-review.
        if (status !== undefined && TRANSIENT_STATUSES.includes(status) && !retried && requests < MAX_REQUESTS - 1) {
          retried = true;
          reportRetry?.(status);
          await delay(500, undefined, { signal: abortSignal }).catch(() => {});
          continue;
        }
        const invalidKey = error instanceof Error && /API_KEY_INVALID|API_KEY_EXPIRED|API key not valid/i.test(error.message);
        if (status === 401 || status === 403 || invalidKey) {
          throw new ProviderError('Gemini authentication or access failed. Check GEMINI_API_KEY, its API restrictions, and the project’s Gemini access.', status);
        }
        if (status === 429) throw new ProviderError('Gemini rate limit or quota exceeded. Wait before retrying and check your Gemini project quota if it persists.', status);
        if (status === 404) throw new ProviderError('Gemini model unavailable. Set GEMINI_MODEL to a model supported by your key and restart.', status);
        if (status === 408 || status === 504) throw new ProviderError('Gemini reported a provider timeout. Try again shortly.', status);
        if (status && status >= 500) throw new ProviderError('Gemini is temporarily unavailable. Try again shortly.', status);
        if (status === 400) throw new ProviderError('Gemini rejected the planning request. Check that GEMINI_MODEL supports structured JSON output.', status);
        throw new ProviderError('Could not reach Gemini. Check the server’s network access and try again.');
      }
    }
    const content = response.text;
    if (!content) throw new ProviderError('Gemini returned an empty or blocked response. Try again with a clearer event type.');
    return JSON.parse(content) as unknown;
  };
  generate.canRevise = () => requests <= MAX_REQUESTS - 2;
  return generate;
}
