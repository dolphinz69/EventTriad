import assert from 'node:assert/strict';
import test from 'node:test';
import type { RunEvent } from '../server/contracts';
import recorded from '../src/recorded-run.json';
import { consumePlanStream, restoreSession, sessionSchema, SESSION_KEY } from '../src/run-boundary';

const fixture = sessionSchema.parse(recorded);
const lines = (events: unknown[]) => events.map(event => JSON.stringify(event)).join('\n');

test('restores valid historical and recorded sessions without changing their data', () => {
  assert.deepEqual(fixture, recorded);
  const historical = { ...fixture, brief: { ...fixture.brief, eventDate: '2020-01-15' } };
  assert.deepEqual(restoreSession(key => key === SESSION_KEY ? JSON.stringify(historical) : null), historical);
});

test('discards invalid stored sessions and tolerates unavailable storage', () => {
  for (const value of ['{', '{}', '{"checked":[]}', JSON.stringify({ ...fixture, events: [null] }),
    JSON.stringify({ ...fixture, events: fixture.events.slice(1) })]) {
    assert.equal(restoreSession(() => value), null);
  }
  assert.equal(restoreSession(() => { throw new Error('Storage is unavailable'); }), null);
});

test('migrates pre-event, event-day and post-event tasks in legacy sessions', () => {
  const eventDate = '2020-01-15';
  const events = fixture.events.map(event => {
    if (event.type !== 'audit') return event;
    const checklist = ['2020-01-14', eventDate, '2020-01-16'].map((dueDate, index) => ({
      ...event.audit.plan.checklist[0], id: 'legacy-' + index, dueDate, phase: undefined,
    }));
    return { ...event, audit: { ...event.audit, plan: { ...event.audit.plan, checklist } } };
  });
  const legacy = { brief: { ...fixture.brief, eventDate }, events, checked: ['legacy-0'] };
  const restored = restoreSession(key => key === 'eventtriad-session-v1' ? JSON.stringify(legacy) : null);
  assert.deepEqual(restored?.checked, ['legacy-0']);
  const audit = restored?.events.find(event => event.type === 'audit');
  assert.deepEqual(audit?.audit.plan.checklist.map(task => task.phase), ['pre-event', 'event-day', 'post-event']);
});

test('accepts split NDJSON chunks, CRLF and a terminal event without a newline', async () => {
  const payload = new TextEncoder().encode(lines(fixture.events).replaceAll('\n', '\r\n'));
  const seen: RunEvent[] = [];
  const response = new Response(new ReadableStream({
    start(controller) {
      for (let i = 0; i < payload.length; i += 37) controller.enqueue(payload.slice(i, i + 37));
      controller.close();
    },
  }));
  await consumePlanStream(response, event => seen.push(event));
  assert.deepEqual(seen, fixture.events);
});

test('preserves validated partial results on malformed, reordered and incomplete streams', async () => {
  const partial = fixture.events.slice(0, -1);
  assert.ok(partial.some(event => event.type === 'audit'));
  for (const [payload, error] of [
    [lines(partial), /ended early/],
    [lines(partial) + '\n{', /invalid data/],
    [lines([...partial, { ...fixture.events.at(-1), status: 'unknown' }]), /invalid data/],
    [lines([...partial, { ...fixture.events.at(-1), sequence: 1 }]), /invalid data/],
    [lines([...partial, { ...fixture.events.at(-1), runId: 'different-run' }]), /invalid data/],
    [lines([...fixture.events, { ...fixture.events[0], sequence: fixture.events.length + 1 }]), /invalid data/],
  ] as const) {
    const seen: RunEvent[] = [];
    await assert.rejects(consumePlanStream(new Response(payload), event => seen.push(event)), error);
    assert.deepEqual(seen, partial);
  }
});
