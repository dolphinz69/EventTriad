import type { IncomingMessage, ServerResponse } from 'node:http';
import { ZodError } from 'zod';
import { localDate, validateBrief } from '../server/contracts';
import { DEFAULT_GEMINI_MODEL, gemini } from '../server/gemini';
import { runPlan } from '../server/run';
import { RUN_TIMEOUT_MS } from '../src/planning-limits';

function reply(res: ServerResponse, status: number, error: string) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify({ error }));
}

async function parse(req: IncomingMessage) {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > 4096) throw new RangeError();
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return reply(res, 405, 'Use POST to generate a plan.');
  }
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) {
    return reply(res, 415, 'Send an application/json request.');
  }
  const today = localDate();
  let brief;
  try {
    // Vercel may provide a parsed JSON body. Vite supplies the raw Node stream.
    const suppliedBody = (req as IncomingMessage & { body?: unknown }).body;
    if (Number(req.headers['content-length']) > 4096) throw new RangeError();
    brief = validateBrief(suppliedBody === undefined ? await parse(req) : suppliedBody, today);
  } catch (error) {
    if (error instanceof RangeError) return reply(res, 413, 'The event brief is too large.');
    return reply(res, 400, error instanceof ZodError ? 'Check the event type, date, budget, guest count and currency.' :
      error instanceof SyntaxError ? 'The event brief is malformed.' : 'Choose an event date today or later in Singapore time.');
  }
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) return reply(res, 503, 'Gemini is not configured. Set GEMINI_API_KEY on the server and restart.');
  const connection = new AbortController();
  res.once('close', () => connection.abort());
  const signal = AbortSignal.any([connection.signal, AbortSignal.timeout(RUN_TIMEOUT_MS)]);
  res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store, no-transform' });
  res.flushHeaders();
  const generate = gemini(key, process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL, signal,
    status => console.warn('EventTriad Gemini retry', JSON.stringify({ status })));
  await runPlan(brief, today, generate, event => {
    if (!res.destroyed) res.write(JSON.stringify(event) + '\n');
  }, diagnostic => console.warn('EventTriad agent failure', JSON.stringify(diagnostic)));
  if (!res.destroyed) res.end();
}
