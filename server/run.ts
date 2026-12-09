import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { assignmentSchema, planSchema, reviewSchema, timeZone,
  type Agent, type Brief, type EventData, type Finding, type RunEvent } from './contracts';
import { checkAssignments, checkPlanReferences, checkReview, OutputReferenceError, validatePlan } from './validation';
import { mastermind } from './prompts/mastermind';
import { workhorse } from './prompts/workhorse';
import { advocate } from './prompts/advocate';

export type Generate = ((prompt: string, data: unknown, schema: z.ZodType) => Promise<unknown>) & {
  canRevise?: () => boolean;
};
export class ProviderError extends Error {
  constructor(message: string, readonly httpStatus?: number) {
    super(message);
  }
}
export type ValidationDiagnostic = { runId: string; agent: Agent; version: number; reason: string; fields?: string[] };

export async function runPlan(brief: Brief, today: string, generate: Generate, emit: (event: RunEvent) => void,
  reportInvalid?: (diagnostic: ValidationDiagnostic) => void) {
  const runId = randomUUID();
  let sequence = 0;
  const send = (data: EventData) => emit({ ...data, runId, sequence: ++sequence, at: new Date().toISOString() });
  const context = { brief, today, timeZone };

  async function stage<T>(agent: Agent, version: number, action: () => Promise<T>) {
    send({ type: 'stage', agent, phase: 'started', version });
    try {
      const result = await action();
      send({ type: 'stage', agent, phase: 'finished', version });
      return result;
    } catch (error) {
      if (error instanceof z.ZodError) {
        reportInvalid?.({ runId, agent, version, reason: 'schema-validation',
          fields: error.issues.slice(0, 8).map(issue => issue.path.join('.') + ':' + issue.code) });
      } else if (error instanceof OutputReferenceError || error instanceof SyntaxError) {
        reportInvalid?.({ runId, agent, version,
          reason: error instanceof OutputReferenceError ? error.message : 'invalid-json' });
      } else if (error instanceof ProviderError && error.httpStatus !== undefined) {
        reportInvalid?.({ runId, agent, version, reason: 'provider-http-' + error.httpStatus });
      }
      send({ type: 'stage', agent, phase: 'failed', version });
      throw error;
    }
  }

  let hasReviewedBlockingDraft = false;
  try {
    const assignments = await stage('mastermind', 1, async () => {
      const result = assignmentSchema.parse(await generate(mastermind.system, context, assignmentSchema));
      checkAssignments(result);
      return result;
    });
    send({ type: 'assignments', assignments });
    let previous;
    let blockers: Finding[] = [];
    let priorReviewBlockers: Finding[] = [];
    for (const version of [1, 2]) {
      const priorPlan = previous;
      const planningContext = { ...context, assignments, ...(priorPlan && { previous: priorPlan, blockers }) };
      const plan = await stage('workhorse', version, async () => {
        const result = planSchema.parse(await generate(workhorse.system, planningContext, planSchema));
        checkPlanReferences(result, assignments, blockers, priorPlan);
        return result;
      });
      const audit = validatePlan(plan, brief, today, version);
      send({ type: 'audit', audit: { ...audit } });
      const review = await stage('advocate', version, async () => {
        const result = reviewSchema.parse(await generate(advocate.system,
          { ...context, assignments, plan, priorReviewBlockers }, reviewSchema));
        checkReview(result, plan, priorReviewBlockers);
        return result;
      });
      send({ type: 'audit', audit: { ...audit, review } });
      priorReviewBlockers = review.findings.filter(finding => finding.severity === 'blocking');
      blockers = [...audit.findings, ...priorReviewBlockers];
      const priorOpen = review.priorFindings.some(item => item.status === 'open');
      const revisionOpen = plan.changes.some(change => change.status === 'open');
      if (!blockers.length && !priorOpen && !revisionOpen) {
        send({ type: 'result', status: 'reviewed', message: 'Independent review complete. No blocking issues remain.' });
        return;
      }
      if (version === 1 && generate.canRevise?.() === false) {
        send({ type: 'result', status: 'needs_attention',
          message: 'The review found blockers. A Gemini retry used the remaining allowance for a complete revision and re-review. Review the findings before committing to the plan.' });
        return;
      }
      if (version === 1) hasReviewedBlockingDraft = true;
      previous = plan;
    }
    send({ type: 'result', status: 'needs_attention',
      message: 'Blocking issues remain after the revision. Review the findings before committing to the plan.' });
  } catch (error) {
    if (hasReviewedBlockingDraft && error instanceof ProviderError && (error.httpStatus ?? 0) >= 500) {
      send({ type: 'result', status: 'needs_attention',
        message: 'The first review found blockers. Gemini became unavailable before the revision could be verified. Review the original findings before committing to the plan.' });
      return;
    }
    send({ type: 'result', status: 'incomplete', message: error instanceof ProviderError ? error.message :
      'An agent returned an invalid response. The last available plan is shown below. Try generating again.' });
  }
}
