import { z } from 'zod';
import { phases } from '../src/presentation';

export const currencies = ['SGD', 'INR', 'USD'] as const;
const id = z.string().regex(/^[A-Za-z0-9_-]{1,40}$/);
const short = z.string().min(1).max(240).describe('One concise sentence. Aim below 160 characters, hard limit 240 characters.');
const detail = z.string().min(1).max(800).describe('Concise text, hard limit 800 characters.');
const date = z.iso.date().describe('Local calendar date in YYYY-MM-DD format, for example 2027-01-23.');
const time = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/)
  .describe('Local 24-hour clock time as HH:mm, for example 09:05. Omit date, seconds and time zone.');
export const briefSchema = z.strictObject({
  eventType: z.string().trim().min(1).max(160),
  eventDate: date,
  budgetMinor: z.number().int().min(1).max(100_000_000_000),
  guestCount: z.number().int().min(1).max(100_000),
  currency: z.enum(currencies),
});

export type Brief = z.infer<typeof briefSchema>;
export const timeZone = 'Asia/Singapore';
export const localDate = (now = new Date()) => new Intl.DateTimeFormat('sv-SE', { timeZone }).format(now);

export const assignmentSchema = z.object({
  assumptions: z.array(short).max(8),
  feasibilityConcerns: z.array(short).max(8).describe('Separate brief concerns, one sentence per concern. Use an empty list if none apply.'),
  tasks: z.array(z.object({
    id, assignee: z.enum(['workhorse', 'advocate']),
    artifact: z.enum(['schedule', 'budget', 'checklist', 'review']),
    instruction: detail, acceptanceCriteria: z.array(short).min(1).max(6),
    dependsOn: z.array(id).max(8),
  })).min(4).max(12),
});
const item = { id, taskId: id };
export const planSchema = z.object({
  assumptions: z.array(short).max(12),
  schedule: z.array(z.object({
    ...item, title: short, start: time, end: time, resourceIds: z.array(id).min(1).max(10),
    guestProgramme: z.boolean(), owner: short, notes: detail,
  })).min(1).max(30),
  budgetItems: z.array(z.object({
    ...item, category: short, description: short, quantity: z.number().int().min(1).max(100_000),
    unitCostMinor: z.number().int().min(0).max(100_000_000_000),
    priceStatus: z.enum(['estimate']), estimateBasis: short,
  })).min(1).max(30),
  checklist: z.array(z.object({
    ...item, action: short, owner: short, phase: z.enum(phases), dueDate: date,
  })).min(1).max(30),
  changes: z.array(z.object({
    findingId: id, status: z.enum(['addressed', 'open']), affectedItemIds: z.array(id).max(30), summary: detail,
  })).max(40),
});
export const reviewSchema = z.object({
  findings: z.array(z.object({
    id, severity: z.enum(['blocking', 'warning']),
    category: z.enum(['budget', 'schedule', 'capacity', 'preparation', 'logistics', 'feasibility']),
    affectedItemIds: z.array(id).max(30), evidence: detail, requestedCorrection: detail,
  })).max(10),
  priorFindings: z.array(z.object({
    findingId: id, status: z.enum(['resolved', 'open']), evidence: detail,
  })).max(40),
});

export type Assignments = z.infer<typeof assignmentSchema>;
export type Plan = z.infer<typeof planSchema>;
export type ScheduleItem = Plan['schedule'][number];
export type Review = z.infer<typeof reviewSchema>;
export type Finding = Review['findings'][number];
export type Agent = 'mastermind' | 'workhorse' | 'advocate';
export type Audit = {
  version: number;
  plan: Plan;
  totals: { lines: Record<string, number>; total: number; remaining: number } | null;
  findings: Finding[];
  findingsTruncated?: boolean;
  review?: Review;
};
export type EventData =
  | { type: 'stage'; agent: Agent; phase: 'started' | 'finished' | 'failed'; version: number }
  | { type: 'assignments'; assignments: Assignments }
  | { type: 'audit'; audit: Audit }
  | { type: 'result'; status: 'reviewed' | 'needs_attention' | 'incomplete'; message: string };
export type RunEvent = EventData & { runId: string; sequence: number; at: string };

export function validateBrief(input: unknown, today = localDate()): Brief {
  const brief = briefSchema.parse(input);
  if (brief.eventDate < today) throw new Error('Choose an event date today or later in Singapore time.');
  return brief;
}
