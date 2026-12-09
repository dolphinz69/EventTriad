import { z } from 'zod';
import { assignmentSchema, briefSchema, planSchema, reviewSchema, type RunEvent } from '../server/contracts';
import { MAX_PROGRAMMATIC_FINDINGS } from './planning-limits';

const auditSchema = z.object({
  version: z.number().int().min(1).max(2),
  plan: planSchema,
  totals: z.object({
    lines: z.record(z.string(), z.number().int().nonnegative()),
    total: z.number().int().nonnegative(),
    remaining: z.number().int(),
  }).nullable(),
  findings: z.array(reviewSchema.shape.findings.element).max(MAX_PROGRAMMATIC_FINDINGS),
  findingsTruncated: z.boolean().optional(),
  review: reviewSchema.optional(),
});
const envelope = {
  runId: z.string().min(1),
  sequence: z.number().int().positive(),
  at: z.iso.datetime(),
};
const runEventSchema = z.discriminatedUnion('type', [
  z.object({
    ...envelope, type: z.literal('stage'), agent: z.enum(['mastermind', 'workhorse', 'advocate']),
    phase: z.enum(['started', 'finished', 'failed']), version: z.number().int().min(1).max(2),
  }),
  z.object({ ...envelope, type: z.literal('assignments'), assignments: assignmentSchema }),
  z.object({ ...envelope, type: z.literal('audit'), audit: auditSchema }),
  z.object({
    ...envelope, type: z.literal('result'), status: z.enum(['reviewed', 'needs_attention', 'incomplete']),
    message: z.string(),
  }),
]) satisfies z.ZodType<RunEvent>;

export const sessionSchema = z.object({
  // Restore historical briefs without applying the current-date intake rule.
  brief: briefSchema,
  events: z.array(runEventSchema).refine(events => events.every((event, index) =>
    event.sequence === index + 1 && event.runId === events[0]?.runId &&
    (event.type !== 'result' || index === events.length - 1))),
  checked: z.array(z.string()),
});
export type Session = z.infer<typeof sessionSchema>;
export const SESSION_KEY = 'eventtriad-session-v2';
const LEGACY_SESSION_KEY = 'eventtriad-session-v1';
const errorSchema = z.object({ error: z.string() });

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function migrateLegacy(value: unknown) {
  if (!isRecord(value) || !isRecord(value.brief) || typeof value.brief.eventDate !== 'string' ||
    !Array.isArray(value.events)) return value;
  const eventDate = value.brief.eventDate;
  const events = value.events.map((event: unknown) => {
    if (!isRecord(event) || event.type !== 'audit' || !isRecord(event.audit) || !isRecord(event.audit.plan) ||
      !Array.isArray(event.audit.plan.checklist)) return event;
    const checklist = event.audit.plan.checklist.map((entry: unknown) => {
      if (!isRecord(entry) || entry.phase != null || typeof entry.dueDate !== 'string') return entry;
      const phase = entry.dueDate < eventDate ? 'pre-event' : entry.dueDate === eventDate ? 'event-day' : 'post-event';
      return { ...entry, phase };
    });
    return { ...event, audit: { ...event.audit, plan: { ...event.audit.plan, checklist } } };
  });
  return { ...value, events };
}

export function restoreSession(getItem: (key: string) => string | null): Session | null {
  try {
    const current = getItem(SESSION_KEY);
    const legacy = current ? null : getItem(LEGACY_SESSION_KEY);
    const raw: unknown = JSON.parse(current || legacy || 'null');
    const restored = sessionSchema.safeParse(legacy ? migrateLegacy(raw) : raw);
    return restored.success ? restored.data : null;
  } catch {
    return null;
  }
}

export async function consumePlanStream(response: Response, onEvent: (event: RunEvent) => void) {
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null);
    const failure = errorSchema.safeParse(body);
    throw new Error(failure.success ? failure.data.error : 'The planner is temporarily unavailable. Try again.');
  }
  if (!response.body) throw new Error('The planning connection returned no output.');
  const stream = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = '';
  let runId: string | undefined;
  let nextSequence = 1;
  let terminal: Extract<RunEvent, { type: 'result' }> | undefined;

  function acceptLine(line: string) {
    if (!line.trim()) return;
    let raw: unknown;
    try { raw = JSON.parse(line); }
    catch { throw new Error('The planning connection sent invalid data. Any draft below is incomplete.'); }
    const parsed = runEventSchema.safeParse(raw);
    if (!parsed.success || terminal || parsed.data.sequence !== nextSequence ||
      (runId !== undefined && parsed.data.runId !== runId)) {
      throw new Error('The planning connection sent invalid data. Any draft below is incomplete.');
    }
    const event = parsed.data;
    runId = event.runId;
    nextSequence++;
    // Commit the verdict only after EOF confirms that it is the final event.
    if (event.type === 'result') terminal = event;
    else onEvent(event);
  }

  try {
    for (;;) {
      const { value, done } = await stream.read();
      if (done) break;
      pending += value;
      const lines = pending.split('\n');
      pending = lines.pop() ?? '';
      for (const line of lines) acceptLine(line);
    }
    acceptLine(pending);
    if (!terminal) throw new Error('The planning connection ended early. Any draft below is incomplete.');
    onEvent(terminal);
  } catch (error) {
    void stream.cancel().catch(() => {});
    throw error;
  } finally {
    stream.releaseLock();
  }
}
