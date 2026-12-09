import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { assignmentSchema, planSchema, reviewSchema, validateBrief, type Assignments, type Brief, type Plan, type RunEvent } from '../server/contracts';
import { checkAssignments, validatePlan } from '../server/validation';
import { ProviderError, runPlan, type Generate, type ValidationDiagnostic } from '../server/run';
import { gemini } from '../server/gemini';
import { displayNarrative, originalOutcomes, remainingBlockers, resourceLabel, reviewerText } from '../src/presentation';
import { ReviewOverview } from '../src/result-panels';

const today = '2026-12-09';
const brief: Brief = { eventType: 'Team workshop', eventDate: '2027-01-20', budgetMinor: 30_000, guestCount: 20, currency: 'SGD' };
const assignments: Assignments = {
  assumptions: [], feasibilityConcerns: [],
  tasks: (['schedule', 'budget', 'checklist', 'review'] as const).map(artifact => ({
    id: artifact, artifact, assignee: artifact === 'review' ? 'advocate' : 'workhorse',
    instruction: 'Complete the ' + artifact, acceptanceCriteria: ['Fits the brief'],
    dependsOn: artifact === 'review' ? ['schedule', 'budget', 'checklist'] : [],
  })),
};
const slot = { id: 'setup', taskId: 'schedule', title: 'Setup', start: '09:00', end: '10:00',
  resourceIds: ['room'], guestProgramme: false, owner: 'Lead', notes: 'Set up the room.' };
const plan: Plan = {
  assumptions: [], changes: [],
  schedule: [slot, { ...slot, id: 'event', title: 'Workshop', start: '10:00', end: '12:00', guestProgramme: true }],
  budgetItems: [{ id: 'meal', taskId: 'budget', category: 'Food', description: 'Lunch',
    quantity: 20, unitCostMinor: 1500, priceStatus: 'estimate', estimateBasis: 'Per guest allowance' }],
  checklist: [{ id: 'room-check', taskId: 'checklist', action: 'Confirm room', owner: 'Lead', phase: 'pre-event', dueDate: '2027-01-05' }],
};
const clean = { findings: [], priorFindings: [] };

async function run(generate: Generate, event = brief) {
  const events: RunEvent[] = [];
  await runPlan(event, today, generate, value => events.push(value));
  return { events, last: events.at(-1) };
}

test('validates input fields, dates, and all three currencies', () => {
  for (const currency of ['SGD', 'INR', 'USD']) {
    assert.deepEqual(validateBrief({ ...brief, currency }, today), { ...brief, currency });
  }
  for (const patch of [{ eventType: ' ' }, { budgetMinor: 0 }, { guestCount: 1.5 }, { eventDate: '2026-12-08' },
    { eventDate: '2027-02-30' }, { currency: 'EUR' }]) {
    assert.throws(() => validateBrief({ ...brief, ...patch }, today));
  }
});

test('calculates exactly at the cap, catches one-cent overrun, and rejects unsafe totals', () => {
  for (const currency of ['SGD', 'INR', 'USD'] as const) {
    const audit = validatePlan(plan, { ...brief, currency }, today, 1);
    assert.equal(audit.totals?.total, 30_000);
    assert.equal(audit.totals?.remaining, 0);
    assert.equal(audit.findings.length, 0);
    assert.match(validatePlan(plan, { ...brief, currency, budgetMinor: 29_999 }, today, 1).findings[0].evidence, /0\.01/);
  }
  const huge = { ...plan, budgetItems: [{ ...plan.budgetItems[0], quantity: 100_000, unitCostMinor: 100_000_000_000 }] };
  assert.equal(validatePlan(planSchema.parse(huge), brief, today, 1).totals, null);
  for (const patch of [{ quantity: 1.5 }, { unitCostMinor: -1 }, { priceStatus: 'verified' }]) {
    assert.equal(planSchema.safeParse({ ...plan, budgetItems: [{ ...plan.budgetItems[0], ...patch }] }).success, false);
  }
});

test('checks adjacent, parallel, inverted and conflicting schedule slots and preparation deadlines', () => {
  assert.equal(validatePlan(plan, brief, today, 1).findings.length, 0);
  const check = (second: Plan['schedule'][number]) => validatePlan({ ...plan, schedule: [slot, second] }, brief, today, 1).findings;
  assert.equal(check({ ...slot, id: 'other', resourceIds: ['different-room'] }).length, 0);
  assert.equal(check({ ...slot, id: 'other', start: '09:30' }).length, 1);
  assert.equal(check({ ...slot, id: 'other', end: '08:30' }).length, 1);
  assert.equal(planSchema.safeParse({ ...plan, schedule: [{ ...slot, start: '25:00' }] }).success, false);
  const result = validatePlan({ ...plan, schedule: [{ ...slot, guestProgramme: true },
    { ...slot, id: 'other', guestProgramme: true, resourceIds: ['other-room'] }],
    checklist: [{ ...plan.checklist[0], dueDate: '2027-01-21' }] }, brief, today, 1);
  assert.deepEqual(result.findings.map(finding => finding.category), ['schedule', 'preparation']);
});

test('accepts phase-appropriate event-day and post-event tasks and rejects inconsistent dates', () => {
  const baseline = plan.checklist[0];
  const sameDay = { ...baseline, phase: 'event-day', dueDate: brief.eventDate } as const;
  const post = { ...baseline, id: 'survey', phase: 'post-event', dueDate: '2027-01-21' } as const;
  const phased = { ...plan, checklist: [baseline, sameDay, post] };
  assert.equal(validatePlan(phased, brief, today, 1).findings.length, 0);
  assert.equal(validatePlan({ ...plan, checklist: [sameDay, post] }, brief, brief.eventDate, 1).findings.length, 0);
  assert.equal(validatePlan({ ...plan, checklist: [
    { ...post, dueDate: brief.eventDate }, { ...sameDay, dueDate: today }, { ...baseline, dueDate: '2026-12-08' },
  ] }, brief, today, 1).findings.length, 3);
});

test('shows currency and labels and distinguishes verified, open and unverified outcomes', () => {
  const over = { ...brief, budgetMinor: 29_000 };
  const before = validatePlan(plan, over, today, 1);
  const reviewerFinding = { id: 'capacity', severity: 'blocking', category: 'capacity', affectedItemIds: [],
    evidence: 'Capacity is unconfirmed.', requestedCorrection: 'Confirm capacity.' } as const;
  before.review = reviewSchema.parse({ findings: [reviewerFinding], priorFindings: [] });
  const fixed = { ...plan, budgetItems: [{ ...plan.budgetItems[0], unitCostMinor: 1400 }] };
  const after = validatePlan(fixed, over, today, 2);
  assert.match(before.findings[0].evidence, /SGD 10\.00/);
  assert.deepEqual(originalOutcomes(before, after).map(item => item.state), ['resolved', 'unverified']);
  assert.equal(remainingBlockers(before, after), 1);
  after.review = reviewSchema.parse({ findings: [], priorFindings: [{ findingId: 'capacity', status: 'resolved', evidence: 'Capacity was checked.' }] });
  assert.deepEqual(originalOutcomes(before, after).map(item => item.state), ['resolved', 'resolved']);
  assert.equal(remainingBlockers(before, after), 0);
  assert.equal(resourceLabel('res_main_hall'), 'Main Hall');
  assert.equal(displayNarrative('Confirm rental within 850,000 minor units (SGD 8,500).', 'SGD'), 'Confirm rental within SGD 8,500.00.');
  assert.equal(reviewerText('The total is SGD 3,500.00. Verify venue fees.', 'budget'), 'Verify venue fees.');
});

test('overview compares validated estimates and shows independent resolutions only after re-review', () => {
  const limit = { ...brief, budgetMinor: 29_000 };
  const before = validatePlan(plan, limit, today, 1);
  before.review = reviewSchema.parse({ findings: [{ id: 'capacity', severity: 'blocking', category: 'capacity',
    affectedItemIds: [], evidence: 'Capacity is unconfirmed.', requestedCorrection: 'Check the room capacity.' }], priorFindings: [] });
  const fixed = { ...plan, budgetItems: [{ ...plan.budgetItems[0], unitCostMinor: 1400 }] };
  const after = validatePlan(fixed, limit, today, 2);
  const render = (status?: string) => renderToStaticMarkup(createElement(ReviewOverview, {
    audits: [before, after], brief: limit, status, elapsed: 1500, onAudit: () => {},
  }));
  assert.match(render(), /Pending re-review/);
  assert.match(render('needs_attention'), /Re-review unavailable/);
  assert.doesNotMatch(render(), /Capacity verified for this room/);
  after.review = reviewSchema.parse({ findings: [], priorFindings: [
    { findingId: 'capacity', status: 'resolved', evidence: 'Capacity verified for this room.' },
  ] });
  const markup = render('reviewed');
  for (const value of ['SGD 300.00', 'SGD 280.00', 'SGD 20.00 saved', 'Programmatic check',
    'Devil’s Advocate', 'Capacity verified for this room.', '1.5 s generation']) assert.ok(markup.includes(value), value);
  assert.match(markup, /<small>Original<\/small>2[\s\S]*?<small>Remaining<\/small>0/);
});

test('a resolved blocker stays resolved when re-review repeats it as a warning', () => {
  const before = validatePlan(plan, brief, today, 1);
  const after = validatePlan(plan, brief, today, 2);
  const finding = { id: 'capacity', category: 'capacity', severity: 'blocking', affectedItemIds: ['setup'],
    evidence: 'Capacity was unverified.', requestedCorrection: 'Check capacity.' } as const;
  before.review = reviewSchema.parse({ findings: [finding], priorFindings: [] });
  assert.equal(originalOutcomes(before, after)[0].state, 'unverified');
  assert.equal(remainingBlockers(before, after), 1);

  const resolvedVerdict = { findingId: finding.id, status: 'resolved', evidence: 'The room capacity meets the brief.' };
  after.review = reviewSchema.parse({ findings: [{ ...finding, severity: 'warning' }], priorFindings: [resolvedVerdict] });
  assert.equal(originalOutcomes(before, after)[0].state, 'resolved');
  assert.equal(originalOutcomes(before, after)[0].evidence, resolvedVerdict.evidence);
  assert.equal(remainingBlockers(before, after), 0);
  const markup = renderToStaticMarkup(createElement(ReviewOverview, {
    audits: [before, after], brief, status: 'reviewed', elapsed: 1000, onAudit: () => {},
  }));
  assert.match(markup, /<small>Remaining<\/small>0/);
  assert.match(markup, /outcome-state resolved/);
  assert.match(markup, /Devil’s Advocate · Warning/);

  after.review = reviewSchema.parse({ findings: [finding], priorFindings: [resolvedVerdict] });
  assert.equal(originalOutcomes(before, after)[0].state, 'open');
  assert.equal(remainingBlockers(before, after), 1);
  after.review = reviewSchema.parse({
    findings: [], priorFindings: [{ ...resolvedVerdict, status: 'open' }],
  });
  assert.equal(originalOutcomes(before, after)[0].state, 'open');
  assert.equal(remainingBlockers(before, after), 1);
});

test('missing findings in a capped revision do not prove an original schedule conflict was fixed', () => {
  const shared = { ...plan.schedule[0], start: '09:00', end: '10:00', guestProgramme: false };
  const pair = [{ ...shared, id: 'original-a', resourceIds: ['main-room'] },
    { ...shared, id: 'original-b', resourceIds: ['main-room'] }];
  const before = validatePlan({ ...plan, schedule: pair }, brief, today, 1);
  const competing = Array.from({ length: 9 }, (_, i) => ({ ...shared, id: 'other-' + i, resourceIds: ['side-room'] }));
  const truncated = validatePlan({ ...plan, schedule: [...competing, ...pair] }, brief, today, 2);
  assert.equal(truncated.findings.length, 30);
  assert.equal(truncated.findingsTruncated, true);
  assert.equal(truncated.findings.some(finding => finding.affectedItemIds.includes('original-a')), false);
  assert.equal(originalOutcomes(before, truncated)[0].state, 'unverified');
  assert.equal(originalOutcomes(before, { ...truncated, findingsTruncated: undefined })[0].state, 'unverified');

  const timeShift = { ...pair[1], start: '10:00', end: '11:00' };
  const corrected = validatePlan({ ...plan, schedule: [pair[0], timeShift] }, brief, today, 2);
  assert.equal(corrected.findingsTruncated, false);
  assert.equal(originalOutcomes(before, corrected)[0].state, 'resolved');
});

test('rejects cyclic task dependencies', () => {
  assert.throws(() => checkAssignments({ ...assignments, tasks: assignments.tasks.map(task =>
    task.id === 'schedule' ? { ...task, dependsOn: ['schedule'] } : task) }));
});

test('chains three distinct requests and passes generated assignments and plan', async () => {
  const prompts = new Set<string>();
  const { events, last } = await run(async (prompt, data, schema) => {
    prompts.add(prompt);
    if (schema === assignmentSchema) return assignments;
    if (schema === planSchema) {
      assert.deepEqual((data as { assignments: Assignments }).assignments, assignments);
      return plan;
    }
    assert.equal(schema, reviewSchema);
    assert.deepEqual((data as { plan: Plan }).plan, plan);
    assert.equal(Object.hasOwn(data as object, 'findings'), false);
    return clean;
  });
  assert.equal(prompts.size, 3);
  assert.equal(last?.type === 'result' && last.status, 'reviewed');
  assert.deepEqual(events.map(event => event.sequence), events.map((_, index) => index + 1));
});

test('revises an overlap plus an independent finding and stops at five calls', async () => {
  const flawed = { ...plan, schedule: [slot, { ...plan.schedule[1], start: '09:30' }] };
  const finding = { id: 'review-risk', severity: 'blocking', category: 'preparation',
    affectedItemIds: ['room-check'], evidence: 'Room confirmation needs more lead time.', requestedCorrection: 'Move deadline earlier.' };
  let requests = 0;
  const { last, events } = await run(async (_prompt, input) => {
    ++requests;
    const data = input as { brief: Brief; blockers: { id: string }[]; priorReviewBlockers: { id: string }[] };
    assert.deepEqual(data.brief, brief);
    if (requests === 1) return assignments;
    if (requests === 2) return flawed;
    if (requests === 3) return { findings: [finding], priorFindings: [] };
    if (requests === 4) {
      assert.deepEqual(data.blockers.map(blocker => blocker.id), ['check-1-1', finding.id]);
      return { ...plan, checklist: [{ ...plan.checklist[0], dueDate: today }],
        changes: data.blockers.map(blocker => ({ findingId: blocker.id, affectedItemIds: [], status: 'addressed', summary: 'Updated plan.' })) };
    }
    assert.equal(data.priorReviewBlockers[0].id, finding.id);
    return { findings: [], priorFindings: [{ findingId: finding.id, status: 'resolved', evidence: 'Deadline moved earlier.' }] };
  });
  assert.equal(requests, 5);
  assert.ok(events.some(event => event.type === 'audit' && event.audit.version === 1 && event.audit.findings.length));
  assert.ok(events.some(event => event.type === 'audit' && event.audit.version === 2 && !event.audit.findings.length));
  assert.equal(last?.type === 'result' && last.status, 'reviewed');
});

test('keeps the original infeasible brief and rejects unresolved plans', async () => {
  const infeasible = { ...brief, guestCount: 200, budgetMinor: 100, eventDate: today };
  let calls = 0;
  const { last } = await run(async (_prompt, input) => {
    const data = input as { brief: Brief; blockers: { id: string }[] };
    assert.deepEqual(data.brief, infeasible);
    ++calls;
    if (calls === 1) return assignments;
    if (calls === 2) return plan;
    if (calls === 4) return { ...plan, changes: data.blockers.map(item => ({ findingId: item.id, status: 'open',
      affectedItemIds: [], summary: 'Budget and lead time do not fit.' })) };
    return clean;
  }, infeasible);
  assert.equal(calls, 5);
  assert.equal(last?.type === 'result' && last.status, 'needs_attention');
});

test('malformed output halts before the next agent', async () => {
  let calls = 0;
  const { last, events } = await run(async () => { ++calls; return { invalid: true }; });
  assert.equal(calls, 1);
  assert.equal(last?.type === 'result' && last.status, 'incomplete');
  assert.ok(events.some(event => event.type === 'stage' && event.phase === 'failed'));
});

test('reports the exact rejected revision reference without logging the output or accepting it', async () => {
  const over = { ...brief, budgetMinor: 29_999 };
  const diagnostics: ValidationDiagnostic[] = [];
  const events: RunEvent[] = [];
  let requests = 0;
  await runPlan(over, today, async (_prompt, _input, schema) => {
    requests++;
    if (schema === assignmentSchema) return assignments;
    if (schema === reviewSchema) return clean;
    if (requests === 2) return plan;
    return { ...plan, changes: [{ findingId: 'untrusted-value', affectedItemIds: [],
      status: 'addressed', summary: 'Untrusted revision text.' }] };
  }, event => events.push(event), diagnostic => diagnostics.push(diagnostic));
  assert.equal(requests, 4);
  assert.equal(diagnostics.length, 1);
  assert.equal(diagnostics[0].agent, 'workhorse');
  assert.equal(diagnostics[0].version, 2);
  assert.equal(diagnostics[0].reason, 'unknown-revision-finding-id');
  assert.doesNotMatch(JSON.stringify(diagnostics), /untrusted/i);
  assert.equal(events.some(event => event.type === 'audit' && event.audit.version === 2), false);
  const result = events.at(-1);
  assert.equal(result?.type === 'result' && result.status, 'incomplete');
});

test('provider timeout and quota errors preserve the last displayable draft', async () => {
  for (const message of ['An agent timed out. Try again.', 'Gemini is rate limited. Wait a moment and try again.']) {
    const { last, events } = await run(async (_prompt, _input, schema) => {
      if (schema === assignmentSchema) return assignments;
      if (schema === planSchema) return plan;
      throw new ProviderError(message);
    });
    assert.equal(last?.type === 'result' && last.status, 'incomplete');
    assert.equal(last?.type === 'result' && last.message, message);
    assert.ok(events.some(event => event.type === 'audit' && !event.audit.review));
  }
});

test('Gemini adapter sends the system instruction and schema and does not retry a 429', async (t) => {
  const requests = t.mock.method(globalThis, 'fetch', async (_input: RequestInfo | URL, _init?: RequestInit) => {
    return Response.json({ error: { code: 429, message: 'Quota exceeded', status: 'RESOURCE_EXHAUSTED' } }, { status: 429 });
  });
  const generate = gemini('test-only-key', 'gemini-flash-latest', new AbortController().signal);
  await assert.rejects(generate('Separate system instruction', { brief }, planSchema), /rate limit or quota/);
  assert.equal(requests.mock.callCount(), 1);
  const [input, init] = requests.mock.calls[0].arguments;
  const request = new Request(input, init);
  const body = await request.json();
  assert.match(new URL(request.url).pathname, /:generateContent$/);
  assert.equal(request.headers.get('x-goog-api-key'), 'test-only-key');
  assert.equal(body.systemInstruction.parts[0].text, 'Separate system instruction');
  assert.equal(JSON.parse(body.contents[0].parts[0].text).brief.currency, 'SGD');
  assert.equal(body.generationConfig.responseMimeType, 'application/json');
  assert.equal(body.generationConfig.responseJsonSchema.type, 'object');
  const schedule = body.generationConfig.responseJsonSchema.properties.schedule;
  assert.equal(schedule.maxItems, undefined);
  assert.match(schedule.items.properties.start.description, /HH:mm/);
  assert.equal(schedule.items.properties.start.pattern, undefined);
  assert.match(body.generationConfig.responseJsonSchema.properties.assumptions.items.description, /hard limit 240/);
  assert.equal(assignmentSchema.safeParse({ ...assignments, feasibilityConcerns: ['x'.repeat(241)] }).success, false);
});

test('Gemini adapter provides actionable errors without returning raw provider details', async (t) => {
  const cases = [
    [400, 'API_KEY_INVALID', /authentication/],
    [403, 'PERMISSION_DENIED', /authentication/],
    [404, 'NOT_FOUND', /model unavailable/],
    [400, 'INVALID_ARGUMENT', /structured JSON/],
    [504, 'DEADLINE_EXCEEDED', /provider timeout/],
    [501, 'UNIMPLEMENTED', /temporarily unavailable/],
  ] as const;
  let providerResponse: Response;
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => providerResponse);
  for (const [status, reason, expected] of cases) {
    const generate = gemini('test-only-key', 'gemini-3.5-flash-lite', new AbortController().signal);
    providerResponse = Response.json({ error: { code: status, message: reason + ' private detail' } }, { status });
    await assert.rejects(generate('Test instruction', { brief }, assignmentSchema), error =>
      error instanceof ProviderError && expected.test(error.message) && !error.message.includes('private detail'));
  }
  const expired = AbortSignal.abort();
  const expiredGenerate = gemini('test-only-key', 'gemini-3.5-flash-lite', expired);
  await assert.rejects(expiredGenerate('Test instruction', { brief }, assignmentSchema), /run reached its time limit/);
  assert.equal(fetchMock.mock.callCount(), cases.length);
});

test('retries one transient Gemini failure without exceeding the five-request cap', async (t) => {
  let requests = 0;
  const retryStatuses: number[] = [];
  t.mock.method(globalThis, 'fetch', async () => {
    if (++requests === 1 || requests === 5) {
      return Response.json({ error: { code: 503, message: 'Busy', status: 'UNAVAILABLE' } }, { status: 503 });
    }
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(assignments) }] } }] });
  });
  const generate = gemini('test-only-key', 'gemini-3.5-flash-lite', new AbortController().signal,
    status => retryStatuses.push(status));
  for (let result = 0; result < 3; result++) {
    assert.deepEqual(await generate('System instruction', { brief }, assignmentSchema), assignments);
  }
  assert.equal(generate.canRevise?.(), false);
  await assert.rejects(generate('System instruction', { brief }, assignmentSchema), /temporarily unavailable/);
  await assert.rejects(generate('System instruction', { brief }, assignmentSchema), /request limit/);
  assert.equal(requests, 5);
  assert.deepEqual(retryStatuses, [503]);
});

test('keeps a verified blocker and skips the revision when two provider requests do not remain', async () => {
  const generate: Generate = async (_prompt, _input, schema) => {
    if (schema === assignmentSchema) return assignments;
    if (schema === planSchema) return plan;
    return clean;
  };
  generate.canRevise = () => false;
  const events: RunEvent[] = [];
  await runPlan({ ...brief, budgetMinor: 29_000 }, today, generate, event => events.push(event));
  assert.equal(events.filter(event => event.type === 'stage' && event.phase === 'started').length, 3);
  const result = events.at(-1);
  assert.equal(result?.type === 'result' && result.status, 'needs_attention');
  assert.ok(events.some(event => event.type === 'audit' && event.audit.findings.some(finding => finding.category === 'budget')));
});

test('preserves completed first-pass blockers when Gemini returns a server error during revision', async () => {
  const limit = { ...brief, budgetMinor: 29_000 };
  let requests = 0;
  const { events, last } = await run(async (_prompt, _input, schema) => {
    if (++requests === 4) throw new ProviderError('Gemini is temporarily unavailable.', 503);
    if (schema === assignmentSchema) return assignments;
    if (schema === planSchema) return plan;
    return clean;
  }, limit);
  assert.equal(requests, 4);
  assert.equal(last?.type === 'result' && last.status, 'needs_attention');
  assert.ok(events.some(event => event.type === 'audit' && event.audit.version === 1 &&
    event.audit.review && event.audit.findings.some(finding => finding.category === 'budget')));
  assert.equal(events.some(event => event.type === 'audit' && event.audit.version === 2), false);
});
