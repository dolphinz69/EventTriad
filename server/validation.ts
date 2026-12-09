import type { Assignments, Audit, Brief, Finding, Plan, Review, ScheduleItem } from './contracts';
import { money, phaseNames } from '../src/presentation';
import { MAX_PROGRAMMATIC_FINDINGS } from '../src/planning-limits';

export class OutputReferenceError extends Error {}

function unique(ids: string[]) {
  return new Set(ids).size === ids.length;
}

export function checkAssignments(assignments: Assignments) {
  const tasks = new Map(assignments.tasks.map(task => [task.id, task]));
  if (tasks.size !== assignments.tasks.length) throw new OutputReferenceError('duplicate-task-id');
  const artifacts = ['schedule', 'budget', 'checklist', 'review'] as const;
  for (const artifact of artifacts) {
    if (!assignments.tasks.some(task => task.artifact === artifact)) throw new OutputReferenceError('missing-assignment');
  }
  const complete = new Set<string>();
  function visit(id: string, path: Set<string>) {
    if (complete.has(id)) return;
    const task = tasks.get(id);
    if (!task || path.has(id)) throw new OutputReferenceError('invalid-task-dependency');
    path.add(id);
    for (const dependency of task.dependsOn) {
      if (tasks.get(dependency)?.artifact === 'review') throw new OutputReferenceError('task-depends-on-review');
      visit(dependency, path);
    }
    path.delete(id);
    complete.add(id);
  }
  for (const task of assignments.tasks) {
    if ((task.artifact === 'review') !== (task.assignee === 'advocate')) throw new OutputReferenceError('invalid-task-assignee');
    visit(task.id, new Set());
  }
}

export function checkPlanReferences(plan: Plan, assignments: Assignments, blockers: Finding[], previous?: Plan) {
  const groups = [
    ['schedule', plan.schedule], ['budget', plan.budgetItems], ['checklist', plan.checklist],
  ] as const;
  const items = groups.flatMap(([, entries]) => entries.map(entry => entry.id));
  if (!unique(items)) throw new OutputReferenceError('duplicate-plan-item-id');
  for (const [artifact, entries] of groups) {
    const tasks = assignments.tasks.filter(task => task.artifact === artifact);
    const ids = new Set(tasks.map(task => task.id));
    if (entries.some(entry => !ids.has(entry.taskId)) ||
      tasks.some(task => !entries.some(entry => entry.taskId === task.id))) throw new OutputReferenceError('invalid-artifact-task-reference');
  }
  const blockerIds = new Set(blockers.map(finding => finding.id));
  const knownItems = new Set([...items, ...(previous ? itemIds(previous) : [])]);
  if (plan.changes.length !== blockers.length) throw new OutputReferenceError('revision-finding-count');
  if (!unique(plan.changes.map(change => change.findingId))) throw new OutputReferenceError('duplicate-revision-finding-id');
  if (plan.changes.some(change => !blockerIds.has(change.findingId))) throw new OutputReferenceError('unknown-revision-finding-id');
  if (plan.changes.some(change => change.affectedItemIds.some(id => !knownItems.has(id)))) {
    throw new OutputReferenceError('unknown-revision-plan-item-id');
  }
}

function itemIds(plan: Plan) {
  return [...plan.schedule, ...plan.budgetItems, ...plan.checklist].map(item => item.id);
}

export function checkReview(review: Review, plan: Plan, prior: Finding[]) {
  const ids = new Set(itemIds(plan));
  const priorIds = new Set(prior.map(finding => finding.id));
  if (!unique(review.findings.map(finding => finding.id))) throw new OutputReferenceError('duplicate-review-finding-id');
  if (review.findings.some(finding => finding.id.startsWith('check-'))) throw new OutputReferenceError('reserved-review-finding-id');
  if (review.findings.some(finding => finding.affectedItemIds.some(id => !ids.has(id)))) {
    throw new OutputReferenceError('unknown-review-plan-item-id');
  }
  if (review.priorFindings.length !== prior.length) throw new OutputReferenceError('prior-review-finding-count');
  if (!unique(review.priorFindings.map(finding => finding.findingId))) throw new OutputReferenceError('duplicate-prior-review-finding-id');
  if (review.priorFindings.some(finding => !priorIds.has(finding.findingId))) {
    throw new OutputReferenceError('unknown-prior-review-finding-id');
  }
}

function overlaps(a: ScheduleItem, b: ScheduleItem) {
  return a.start < b.end && b.start < a.end &&
    ((a.guestProgramme && b.guestProgramme) || a.resourceIds.some(id => b.resourceIds.includes(id)));
}

export function validatePlan(plan: Plan, brief: Brief, today: string, version: number): Audit {
  const findings: Finding[] = [];
  let findingsTruncated = false;
  // Keep the actionable payload bounded even when every pair in a large schedule overlaps.
  function add(category: Finding['category'], ids: string[], evidence: string, requestedCorrection: string) {
    if (findings.length === MAX_PROGRAMMATIC_FINDINGS) {
      findingsTruncated = true;
      return;
    }
    findings.push({ id: 'check-' + version + '-' + (findings.length + 1), severity: 'blocking',
      category, affectedItemIds: ids, evidence, requestedCorrection });
  }
  const lines: Record<string, number> = Object.create(null);
  let total = 0;
  let totals: Audit['totals'] = null;
  for (const item of plan.budgetItems) {
    lines[item.id] = item.quantity * item.unitCostMinor;
    total += lines[item.id];
  }
  if (!Number.isSafeInteger(total)) {
    add('budget', [], 'The budget total exceeds the supported precision.', 'Correct unrealistic quantities or unit costs.');
  } else {
    totals = { lines, total, remaining: brief.budgetMinor - total };
    if (total > brief.budgetMinor) {
      add('budget', [], 'Estimated total exceeds the budget by ' + money(total - brief.budgetMinor, brief.currency) + '.',
        'Reduce or replace estimated expenses while retaining the event requirements.');
    }
  }
  for (const [index, slot] of plan.schedule.entries()) {
    if (slot.end <= slot.start) {
      add('schedule', [slot.id], slot.title + ' ends at or before its start.', 'Use a positive duration on the event date.');
      continue;
    }
    for (const other of plan.schedule.slice(0, index)) {
      if (other.end > other.start && overlaps(slot, other)) {
        add('schedule', [other.id, slot.id], other.title + ' overlaps ' + slot.title + ' on a shared resource or guest programme.',
          'Reschedule one slot or assign genuinely independent resources and audiences.');
      }
    }
  }
  for (const entry of plan.checklist) {
    const valid = entry.phase === 'pre-event' ? entry.dueDate >= today && entry.dueDate < brief.eventDate :
      entry.phase === 'event-day' ? entry.dueDate === brief.eventDate : entry.dueDate > brief.eventDate;
    if (!valid) {
      add('preparation', [entry.id], entry.action + ' has a deadline outside its ' + phaseNames[entry.phase].toLowerCase() + ' phase.',
        'Set a date that matches the task phase, or move the task to the appropriate phase.');
    }
  }
  return { version, plan, totals, findings, findingsTruncated };
}
