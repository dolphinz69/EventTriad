import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { currencies, localDate, validateBrief, type Agent, type Audit, type Brief, type RunEvent } from '../server/contracts';
import { CLIENT_TIMEOUT_MS } from './planning-limits';
import { displayNarrative, issueCounts, money } from './presentation';
import { AuditPanel, Budget, Checklist, ReviewOverview, Schedule } from './result-panels';
import recorded from './recorded-run.json';
import './style.css';

const agents = ['mastermind', 'workhorse', 'advocate'] as const;
const names = { mastermind: 'Mastermind', workhorse: 'Workhorse', advocate: 'Devil’s Advocate' };
const roles = { mastermind: 'Turns the brief into tasks', workhorse: 'Drafts and revises the plan', advocate: 'Challenges costs and logistics' };
const presets = [
  { name: 'University Hackathon', eventType: 'University AI Hackathon', budget: 3500, currency: 'SGD', guests: 100,
    description: 'Plan a full-day programme, meal breaks, and venue logistics.' },
  { name: 'Birthday Celebration', eventType: 'Birthday Celebration', budget: 500, currency: 'SGD', guests: 25,
    description: 'Balance food, activities, and essentials on a modest budget.' },
  { name: 'Extreme Budget Challenge', eventType: 'Community Celebration', budget: 1000, currency: 'INR', guests: 500,
    description: 'See how the reviewer flags costs and assumptions that may be infeasible.' },
] as const;
const tabs = ['Overview', 'Schedule', 'Budget', 'Checklist', 'Audit'] as const;
type View = typeof tabs[number];
type Session = { brief: Brief; events: RunEvent[]; checked: string[] };
const recordedRun = recorded as Session;
const storeKey = 'eventtriad-session-v2';
const stageLabels = { started: 'Working', finished: 'Complete', failed: 'Stopped' };
const statusLabels = { reviewed: 'Reviewed', needs_attention: 'Needs attention', incomplete: 'Incomplete' };

function readSession(): Session | null {
  try {
    const current = sessionStorage.getItem(storeKey);
    if (current) return JSON.parse(current) as Session;
    const previous = JSON.parse(sessionStorage.getItem('eventtriad-session-v1') || 'null') as Session | null;
    if (!previous) return null;
    for (const event of previous.events) {
      if (event.type !== 'audit') continue;
      for (const entry of event.audit.plan.checklist) {
        entry.phase ??= entry.dueDate < previous.brief.eventDate ? 'pre-event' :
          entry.dueDate === previous.brief.eventDate ? 'event-day' : 'post-event';
      }
    }
    return previous;
  }
  catch { return null; }
}

function minor(value: string) {
  const match = /^(\d{1,10})(?:\.(\d{1,2}))?$/.exec(value.trim());
  return match ? Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0')) : NaN;
}

async function consume(response: Response, onEvent: (event: RunEvent) => void) {
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.error || 'The planner is temporarily unavailable. Try again.');
  }
  if (!response.body) throw new Error('The planning connection returned no output.');
  const stream = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = '';
  let complete = false;
  try {
    for (;;) {
      const { value, done } = await stream.read();
      if (done) break;
      pending += value;
      const lines = pending.split('\n');
      pending = lines.pop() ?? '';
      for (const line of lines.filter(Boolean)) {
        const event = JSON.parse(line) as RunEvent;
        complete ||= event.type === 'result';
        onEvent(event);
      }
    }
    if (!complete) throw new Error('The planning connection ended early. Any draft below is incomplete.');
  } finally {
    stream.releaseLock();
  }
}

function AgentMark({ agent }: { agent: Agent }) {
  const paths = {
    mastermind: 'M12 3 15 9 21 12 15 15 12 21 9 15 3 12 9 9Z M12 9v6 M9 12h6',
    workhorse: 'M4 5h16v14H4z M4 10h16 M9 10v9 M13 14h4',
    advocate: 'M12 3 20 6v5c0 5-3 8-8 10-5-2-8-5-8-10V6z M9 12l2 2 4-5',
  };
  return <span className={'avatar ' + agent} aria-hidden="true">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round"><path d={paths[agent]} /></svg>
  </span>;
}

function PresetList({ onSelect }: { onSelect: (preset: typeof presets[number]) => void }) {
  return <div className="preset-list">{presets.map((preset, index) => <button type="button" key={preset.name}
    className="preset" onClick={() => onSelect(preset)}>
    <span className={'preset-icon preset-' + index} aria-hidden="true">{['⌘', '✧', '↯'][index]}</span>
    <span><strong>{preset.name}</strong><small>{preset.currency} {preset.budget.toLocaleString('en-SG')} · {preset.guests} guests</small>
      <span className="preset-description">{preset.description}</span></span>
    <span className="preset-arrow" aria-hidden="true">↗</span>
  </button>)}</div>;
}

function Collaboration({ events, audits, navigate, currency }: { events: RunEvent[]; audits: Audit[]; navigate: (view: View) => void; currency: string }) {
  const assignments = events.find(event => event.type === 'assignments')?.assignments;
  const stages = events.filter(event => event.type === 'stage');
  const latestStage = stages.at(-1);
  const version = stages.at(-1)?.version ?? 1;
  return <section className="panel collaboration" aria-labelledby="collaboration">
    <div className="section-head"><h2 id="collaboration">Agent collaboration</h2>
    {stages.length > 0 && <span className="version">{version === 2 ? 'Revision cycle' : 'Initial plan'}</span>}</div>
    <ol className="agents">{agents.map(agent => {
      const latest = stages.findLast(event => event.agent === agent);
      return <li key={agent} className={agent}>
        <AgentMark agent={agent} /><div><strong>{names[agent]}</strong><small>{roles[agent]}</small></div>
        <span className={'agent-state ' + (latest?.phase ?? '')}>{latest ? stageLabels[latest.phase] : 'Waiting'}</span>
      </li>;
    })}</ol>
    <span className="sr-only" role="status">{latestStage &&
      names[latestStage.agent] + ', version ' + latestStage.version + ', ' + stageLabels[latestStage.phase]}</span>
    {stages.length > 0 && <details>
      <summary>Run timeline and agent outputs</summary>
      <ol className="activity" aria-label="Agent stages">{stages.map(event =>
        <li key={event.sequence}><time dateTime={event.at}>{new Date(event.at).toLocaleTimeString('en-SG', { timeZone: 'Asia/Singapore' })}</time>
          <span>{names[event.agent]} · {event.agent === 'mastermind' ? 'Assignments' : 'Version ' + event.version} · {stageLabels[event.phase]}</span></li>)}</ol>
      {assignments && <div className="task-list"><h3>Mastermind assignments</h3>
        {assignments.feasibilityConcerns.length > 0 && <ul aria-label="Initial feasibility concerns">
          {assignments.feasibilityConcerns.map((concern, index) => <li key={index}>{displayNarrative(concern, currency)}</li>)}
        </ul>}
        {assignments.tasks.map(task => <article className="task" key={task.id}>
          <strong>{task.artifact[0].toUpperCase() + task.artifact.slice(1)}</strong>
          <small>Assigned to {names[task.assignee]}</small><p>{displayNarrative(task.instruction, currency)}</p>
          <ul>{task.acceptanceCriteria.map((criterion, i) => <li key={i}>{displayNarrative(criterion, currency)}</li>)}</ul>
          {!!task.dependsOn.length && <small>Depends on {task.dependsOn.map(id => assignments.tasks.find(item => item.id === id)?.artifact).filter(Boolean).join(', ')}</small>}
        </article>)}
      </div>}
      {audits.map(audit => <article className="task deliverables" key={audit.version}>
        <strong>Version {audit.version} outputs</strong>
        <p>Workhorse produced {audit.plan.schedule.length} schedule entries, {audit.plan.budgetItems.length} cost estimates, and {audit.plan.checklist.length} checklist tasks.</p>
        <p>{audit.review ? 'Devil’s Advocate reported ' + audit.review.findings.length + ' findings.' : 'Independent review has not completed.'} Programmatic checks reported {audit.findings.length}.</p>
        <button type="button" className="text-button" onClick={() => navigate('Audit')}>View review and changes</button>
      </article>)}
    </details>}
  </section>;
}

function Metrics({ brief, audits, elapsed, running }: { brief: Brief; audits: Audit[]; elapsed: number; running: boolean }) {
  const latest = audits.at(-1);
  const first = audits[0];
  const counts = first && issueCounts(first, audits[1]);
  const remaining = latest?.totals?.remaining;
  return <dl className="summary-metrics">
    <div><dt>Total budget</dt><dd>{money(brief.budgetMinor, brief.currency)}</dd></div>
    <div><dt>Estimated expenditure</dt><dd>{latest?.totals ? money(latest.totals.total, brief.currency) : '—'}</dd></div>
    <div><dt>{remaining !== undefined && remaining < 0 ? 'Over budget' : 'Remaining budget'}</dt>
      <dd className={remaining !== undefined && remaining < 0 ? 'over-budget' : ''}>
        {remaining === undefined ? '—' : money(Math.abs(remaining), brief.currency)}</dd></div>
    <div><dt>Issues identified / resolved</dt><dd>{counts ? counts.identified + ' / ' + counts.resolved : '—'}</dd></div>
    <div><dt>{running ? 'Elapsed time' : 'Generation duration'}</dt><dd>{(elapsed / 1000).toFixed(1)} s</dd></div>
  </dl>;
}

function App() {
  const [session, setSession] = useState(readSession);
  const [demo, setDemo] = useState(false);
  const [demoChecked, setDemoChecked] = useState<string[]>([]);
  const [view, navigate] = useState<View>('Overview');
  const [error, setError] = useState('');
  const [running, setRunning] = useState(false);
  const [now, setNow] = useState(Date.now);
  const busy = useRef(false);
  const startedAt = useRef(0);
  const form = useRef<HTMLFormElement>(null);
  const workspaceHeading = useRef<HTMLHeadingElement>(null);
  const active = demo ? recordedRun : session;
  const saved = active?.brief;
  const events = active?.events ?? [];
  const result = events.findLast(event => event.type === 'result');
  const audits = [...new Map(events.flatMap(event => event.type === 'audit' ? [[event.audit.version, event.audit] as const] : [])).values()];
  const latest = audits.at(-1);
  const checked = demo ? demoChecked : session?.checked ?? [];
  const state = result?.status ?? (!running && active ? 'incomplete' : undefined);
  const status = state ? statusLabels[state] : running ? 'In progress' : 'Ready to plan';
  const firstTime = events[0] ? Date.parse(events[0].at) : startedAt.current;
  const lastTime = events.at(-1)?.at;
  const elapsed = !firstTime ? 0 : Math.max(0, (running ? now : lastTime ? Date.parse(lastTime) : now) - firstTime);

  useEffect(() => {
    try { if (session) sessionStorage.setItem(storeKey, JSON.stringify(session)); }
    catch { /* The current tab still retains its state. */ }
  }, [session]);

  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [running]);

  function fillExample(preset: typeof presets[number]) {
    const example = {
      eventType: preset.eventType, eventDate: localDate(new Date(Date.now() + 35 * 86_400_000)),
      budget: String(preset.budget), currency: preset.currency, guests: String(preset.guests),
    };
    for (const [key, value] of Object.entries(example)) {
      const control = form.current?.elements.namedItem(key);
      if (control instanceof HTMLInputElement || control instanceof HTMLSelectElement) control.value = value;
    }
    setError('');
    form.current?.querySelector<HTMLButtonElement>('button[type="submit"]')?.focus();
  }

  function toggleDemo() {
    setDemo(current => !current);
    navigate('Overview');
    if (!demo) requestAnimationFrame(() => workspaceHeading.current?.focus());
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    setError('');
    let brief;
    try {
      const fields = new FormData(event.currentTarget);
      brief = validateBrief({
        eventType: fields.get('eventType'), eventDate: fields.get('eventDate'),
        budgetMinor: minor(String(fields.get('budget') ?? '')),
        guestCount: Number(fields.get('guests')), currency: fields.get('currency'),
      });
    } catch (validationError) {
      if (validationError instanceof Error && validationError.name !== 'ZodError') setError(validationError.message);
      else setError('Enter a valid event type, date, positive budget with up to two decimals, and a whole guest count.');
      return;
    }
    busy.current = true;
    startedAt.current = Date.now();
    setNow(startedAt.current);
    setRunning(true);
    setDemo(false);
    navigate('Overview');
    setSession({ brief, events: [], checked: [] });
    try {
      const response = await fetch('/api/plan', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(brief),
        signal: AbortSignal.timeout(CLIENT_TIMEOUT_MS),
      });
      await consume(response, runEvent => setSession(current => current && { ...current, events: [...current.events, runEvent] }));
    } catch (err) {
      setError(err instanceof Error && err.name === 'TimeoutError' ? 'The planning request timed out. Try again.' :
        err instanceof Error && err.name !== 'TypeError' ? err.message : 'Could not reach the planning service. Check your connection and try again.');
    } finally {
      busy.current = false;
      setNow(Date.now());
      setRunning(false);
    }
  }

  function toggle(id: string) {
    const update = (ids: string[]) => ids.includes(id) ? ids.filter(value => value !== id) : [...ids, id];
    if (demo) setDemoChecked(update);
    else setSession(current => current && { ...current, checked: update(current.checked) });
  }

  return <>
    <header className="top"><div className="shell brand"><span className="logo" aria-hidden="true">◈</span>
      <strong>EventTriad</strong><span>AI event planning</span></div></header>
    <main className="shell">
      <section className="hero" aria-labelledby="tagline">
        <div className="hero-copy"><h1 id="tagline">Plan smarter. Catch mistakes before they happen.</h1>
          <p>Turn an event brief into a schedule, budget, and checklist. An independent AI reviewer checks for gaps and sends blocking issues back for correction.</p>
          <div className="hero-actions">
            <a href="#event-brief" className="primary-link">Plan an event</a>
            <button type="button" className="hero-demo" disabled={running} onClick={toggleDemo}>
              <span aria-hidden="true">{demo ? '↶' : '▷'}</span>{demo ? 'Return to live workspace' : 'View recorded demo'}
            </button>
          </div>
        </div>
        <ol className="hero-agents" aria-label="How the three agents collaborate">{agents.map(agent =>
          <li key={agent} className={agent}><AgentMark agent={agent} />
            <div><strong>{names[agent]}</strong><small>{roles[agent]}</small></div></li>)}</ol>
      </section>
      <div className="layout">
        <aside><section className="panel brief-panel" aria-labelledby="event-brief">
          <div className="section-head"><h2 id="event-brief" tabIndex={-1}>Event brief</h2></div>
          <form ref={form} onSubmit={submit}>
            <fieldset disabled={running}>
              <label>Event type<input name="eventType" defaultValue={session?.brief.eventType} placeholder="e.g. University hackathon" required maxLength={160} /></label>
              <label>Event date<input name="eventDate" type="date" defaultValue={session?.brief.eventDate} min={localDate()} required /></label>
              <div className="form-row">
                <label>Total budget<input name="budget" type="text" inputMode="decimal" defaultValue={session ? String(session.brief.budgetMinor / 100) : undefined} placeholder="3500" required /></label>
                <label>Currency<select name="currency" defaultValue={session?.brief.currency ?? 'SGD'}>{currencies.map(code => <option key={code}>{code}</option>)}</select></label>
              </div>
              <label>Guest count<input name="guests" type="number" min="1" max="100000" step="1" defaultValue={session?.brief.guestCount} placeholder="100" required /></label>
              <small className="form-note">Singapore time · One event day</small>
              <button className="generate" type="submit">{running ? 'Generating plan…' : 'Generate live plan'} <span aria-hidden="true">→</span></button>
            </fieldset>
          </form>
          {error && <p role="alert" className="alert">{error}</p>}
        </section></aside>

        <div className="output">
          <div className="workspace-head"><h2 tabIndex={-1} ref={workspaceHeading}>{demo ? 'Recorded demonstration' : 'Live workspace'}</h2>
            <span className={'status ' + (state ?? '')} role="status">{status}</span></div>
          {demo && <p className="notice demo-banner" role="status">Previous Gemini run from {localDate(new Date(events[0].at))}. Opening this result makes no API calls.</p>}
          {result && <p role={result.status === 'incomplete' ? 'alert' : 'status'} className={'notice ' + result.status}>{result.message}</p>}
          {saved && <section className="panel event-summary" aria-label="Event overview">
            <div><small>{saved.eventDate} · {saved.guestCount} guests</small><h2>{saved.eventType}</h2></div>
            {latest && <span className="version">Version {latest.version}</span>}
            <Metrics brief={saved} audits={audits} running={running} elapsed={elapsed} />
          </section>}
          {saved && <Collaboration events={events} audits={audits} navigate={navigate} currency={saved.currency} />}
          {!saved && <section className="panel presets" aria-labelledby="presets-heading">
            <h3 id="presets-heading">Try an example</h3>
            <p className="muted">Choose a scenario to fill the brief, then generate a live plan.</p>
            <PresetList onSelect={fillExample} />
          </section>}
          {saved && !latest && <section className="panel empty"><h2>{running ? 'Building your plan' : 'A plan is unavailable'}</h2>
            <p>{running ? 'Agent progress updates as each real request starts and completes.' : 'Review the message above and submit the brief again to start a new run.'}</p></section>}
          {latest && saved && <>
            <nav className="tabs" aria-label="Plan sections">{tabs.map(tab => <button type="button" key={tab} aria-current={view === tab ? 'page' : undefined}
              onClick={() => navigate(tab)}>{tab}</button>)}</nav>
            {view === 'Overview' && <>
              <ReviewOverview audits={audits} brief={saved} status={state} elapsed={elapsed}
                onAudit={() => navigate('Audit')} />
              <section className="panel assumptions">
              <h2>Assumptions to confirm</h2>
              <p className="muted">Check these conditions before you commit funds or confirm the event.</p>
              {latest.plan.assumptions.length ? <ul>{latest.plan.assumptions.map((value, i) => <li key={i}>{displayNarrative(value, saved.currency)}</li>)}</ul> :
                <p>No assumptions were listed for this version. Vendor pricing and availability still require confirmation.</p>}
              </section>
            </>}
            {view === 'Schedule' && <Schedule audit={latest} currency={saved.currency} />}
            {view === 'Budget' && <Budget audit={latest} brief={saved} />}
            {view === 'Checklist' && <Checklist audit={latest} checked={checked} toggle={toggle} running={running} />}
            {view === 'Audit' && <AuditPanel audits={audits} brief={saved} status={state} />}
          </>}
          {saved && !running && <details className="panel preset-switch"><summary>Try another scenario</summary>
            <PresetList onSelect={fillExample} />
          </details>}
        </div>
      </div>
    </main>
  </>;
}

createRoot(document.getElementById('root')!).render(<App />);
