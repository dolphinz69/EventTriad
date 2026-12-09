import type { Ref } from 'react';
import type { Audit, Brief, Finding } from '../server/contracts';
import { allocations, blockerCount, displayNarrative, mayOmitFindings, money, originalOutcomes, phases, phaseNames,
  remainingBlockers, resourceLabel, reviewerText } from './presentation';

const palette = ['#4338ca', '#067c77', '#9e4a15', '#7343a8', '#2563aa', '#944162', '#546279'];
const outcomeLabels = { resolved: 'Resolved', open: 'Open', unverified: 'Unverified' };

export function Schedule({ audit, currency }: { audit: Audit; currency: string }) {
  return <section className="panel" aria-labelledby="schedule-heading">
    <h2 id="schedule-heading">Event schedule</h2><p className="muted">Times in Asia/Singapore</p>
    <ol className="schedule">{[...audit.plan.schedule].sort((a, b) => a.start.localeCompare(b.start)).map(slot =>
      <li key={slot.id}><time>{slot.start}–{slot.end}</time><div><strong>{slot.title}</strong>
        <small>{slot.owner} · {slot.resourceIds.map(resourceLabel).join(', ')}</small><p>{displayNarrative(slot.notes, currency)}</p></div></li>)}
    </ol>
  </section>;
}

export function Budget({ audit, brief }: { audit: Audit; brief: Brief }) {
  const { currency, budgetMinor } = brief;
  const { totals } = audit;
  const categories = totals ? allocations(audit.plan, totals) : [];
  const utilisation = totals ? (totals.total / budgetMinor) * 100 : null;
  return <section className="panel budget-panel" aria-labelledby="budget-heading">
    <div className="section-head"><div><h2 id="budget-heading">Budget allocation</h2>
    <p className="muted">Estimated costs in {currency}. Confirm vendor prices before committing.</p></div>
    {utilisation !== null && <strong className="utilisation">{new Intl.NumberFormat('en-SG', { maximumFractionDigits: 1 }).format(utilisation)}% used</strong>}</div>
    {totals && <div className="allocation"><div className="allocation-track" aria-hidden="true">
      {categories.map(([category, amount], i) => amount > 0 && <div key={category}
        style={{ flexGrow: amount, background: palette[i % palette.length] }} />)}</div>
      <ul className="allocation-legend" aria-label="Estimated allocation by category">
        {categories.map(([category, amount], i) => <li key={category}><span className="swatch" aria-hidden="true"
          style={{ background: palette[i % palette.length] }} /><span>{category}</span><strong>{money(amount, currency)}</strong>
          <small>{totals.total ? Math.round(amount / totals.total * 100) : 0}%</small></li>)}
      </ul></div>}
    <h3>Itemised estimates</h3>
    <div className="table-scroll" tabIndex={0} role="region" aria-label="Itemised estimated costs">
      <table><thead><tr><th scope="col">Item</th><th scope="col">Qty</th><th scope="col">Unit estimate</th><th scope="col">Subtotal</th></tr></thead>
        <tbody>{audit.plan.budgetItems.map(item => <tr key={item.id}><th scope="row">{item.description}
          <small>{item.category} · {displayNarrative(item.estimateBasis, currency)}</small></th>
          <td>{item.quantity}</td><td>{money(item.unitCostMinor, currency)}</td>
          <td>{totals ? money(totals.lines[item.id], currency) : 'Unavailable'}</td></tr>)}</tbody>
      </table>
    </div>
  </section>;
}

export function Checklist({ audit, checked, toggle, running }: {
  audit: Audit; checked: string[]; toggle: (id: string) => void; running: boolean;
}) {
  const count = audit.plan.checklist.filter(item => checked.includes(item.id)).length;
  return <section className="panel" aria-labelledby="checklist-heading">
    <div className="section-head"><h2 id="checklist-heading">Preparation checklist</h2>
      <small>{count} of {audit.plan.checklist.length} complete</small></div>
    <progress className="check-progress" value={count} max={audit.plan.checklist.length} aria-label="Checklist completion" />
    {phases.map(phase => {
      const entries = audit.plan.checklist.filter(item => item.phase === phase).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
      return <div key={phase} className="phase"><h3>{phaseNames[phase]}</h3>
        {entries.length === 0 ? <p className="muted">No tasks in this phase.</p> : <ul className="checklist">
          {entries.map(item => <li key={item.id}><label>
            <input type="checkbox" checked={checked.includes(item.id)} disabled={running} onChange={() => toggle(item.id)} />
            <span><strong>{item.action}</strong><small>{item.owner} · Due {item.dueDate}</small></span>
          </label></li>)}
        </ul>}
      </div>;
    })}
  </section>;
}

function FindingCard({ finding, source, audit, currency }: { finding: Finding; source: string; audit: Audit; currency: string }) {
  const names = new Map([
    ...audit.plan.schedule.map(item => [item.id, item.title] as const),
    ...audit.plan.budgetItems.map(item => [item.id, item.description] as const),
    ...audit.plan.checklist.map(item => [item.id, item.action] as const),
  ]);
  const text = (value: string) => displayNarrative(source === 'Programmatic check' ? value : reviewerText(value, finding.category), currency);
  const affected = finding.affectedItemIds.map(id => names.get(id)).filter(Boolean);
  return <article className={'finding ' + finding.severity}>
    <small>{source} · {finding.severity === 'blocking' ? 'Blocking' : 'Warning'} · {finding.category}</small>
    <p>{text(finding.evidence)}</p>
    <p><strong>Requested correction</strong> {text(finding.requestedCorrection)}</p>
    {affected.length > 0 && <small>Affected · {affected.join(' · ')}</small>}
  </article>;
}

function Changes({ before, after, brief }: { before: Audit; after: Audit; brief: Brief }) {
  function entries(audit: Audit) {
    return new Map<string, { group: string; label: string; description: string }>([
      ...audit.plan.schedule.map(item => [item.id, { group: 'Schedule', label: item.title,
        description: [item.start + '–' + item.end, item.owner, item.resourceIds.map(resourceLabel).join(', '), displayNarrative(item.notes, brief.currency)].join(' · ') }] as const),
      ...audit.plan.budgetItems.map(item => [item.id, { group: 'Budget', label: item.description,
        description: [item.quantity + ' × ' + money(item.unitCostMinor, brief.currency), displayNarrative(item.estimateBasis, brief.currency)].join(' · ') }] as const),
      ...audit.plan.checklist.map(item => [item.id, { group: 'Checklist', label: item.action,
        description: [phaseNames[item.phase], item.owner, item.dueDate].join(' · ') }] as const),
    ]);
  }
  const old = entries(before);
  const current = entries(after);
  const changed = [...new Set([...old.keys(), ...current.keys()])].filter(id => JSON.stringify(old.get(id)) !== JSON.stringify(current.get(id)));
  return <details open><summary>Before and after changes</summary>
    {!changed.length && <p>No item-level changes were recorded.</p>}
    {changed.map(id => <article className="diff" key={id}><strong>{(current.get(id) ?? old.get(id))?.group}</strong>
      <div><small>Version 1</small><p>{old.has(id) ? old.get(id)?.label : 'Item added in revision'}</p><small>{old.get(id)?.description}</small></div>
      <div><small>Version 2</small><p>{current.has(id) ? current.get(id)?.label : 'Item removed in revision'}</p><small>{current.get(id)?.description}</small></div>
    </article>)}
  </details>;
}

function ReviewComparison({ before, after, currency, finished }: {
  before: Audit; after: Audit; currency: string; finished: boolean;
}) {
  const delta = before.totals && after.totals ? after.totals.total - before.totals.total : null;
  return <dl className="review-comparison">
    <div><dt>Estimated expenditure</dt><dd>
      <span><small>Original</small>{before.totals ? money(before.totals.total, currency) : 'Unavailable'}</span>
      <span aria-hidden="true">→</span>
      <span><small>Revised</small>{after.totals ? money(after.totals.total, currency) : 'Unavailable'}</span>
    </dd></div>
    <div><dt>Change in estimate</dt><dd>{delta === null ? 'Unavailable' : delta === 0 ? 'No change' :
      money(Math.abs(delta), currency) + (delta < 0 ? ' saved' : ' added')}</dd></div>
    <div><dt>Blocking issues</dt><dd>
      <span><small>Original</small>{blockerCount(before)}{mayOmitFindings(before) ? '+' : ''}</span><span aria-hidden="true">→</span>
      <span><small>{after.review ? 'Remaining' : finished ? 'Re-review unavailable' : 'Pending re-review'}</small>
        {remainingBlockers(before, after)}{mayOmitFindings(after) ? '+' : ''}</span>
    </dd></div>
  </dl>;
}

export function ReviewOverview({ audits, brief, status, elapsed, onAudit }: {
  audits: Audit[]; brief: Brief; status?: string; elapsed: number; onAudit: () => void;
}) {
  const [before, after] = audits;
  const outcomes = after ? originalOutcomes(before, after) : [];
  const resolved = outcomes.filter(outcome => outcome.state === 'resolved');
  return <section className="panel review-overview" aria-labelledby="review-overview-heading">
    <div className="section-head"><div><h3 id="review-overview-heading">Critique and correction</h3>
      <p className="muted">{after ? after.review ? 'The revised plan was checked again.' : status ?
        'Independent re-review did not complete.' : 'The revised plan is awaiting independent re-review.' :
        status === 'reviewed' ? 'The initial plan passed review. No revision was needed.' :
          status === 'needs_attention' ? 'The first plan has unresolved blockers.' :
            status === 'incomplete' ? 'Review ended before a revision was verified.' : 'Review findings appear as the checks complete.'}</p></div>
      <small>{(elapsed / 1000).toFixed(1)} s {status ? 'generation' : 'elapsed'}</small></div>
    {after && <>
      <ReviewComparison before={before} after={after} currency={brief.currency} finished={Boolean(status)} />
      <h4>Verified resolutions</h4>
      {resolved.length === 0 ? <p className="muted">No resolutions have been verified.</p> :
        resolved.map(({ finding, source, evidence }) => <article className="resolution-row" key={source + finding.id}>
          <span className="outcome-state resolved">Resolved</span><div><strong>{source}</strong>
            <span>{displayNarrative(source === 'Programmatic check' ? finding.evidence :
              reviewerText(finding.evidence, finding.category), brief.currency)}</span>
            {evidence && <small>{displayNarrative(reviewerText(evidence, finding.category), brief.currency)}</small>}
          </div>
        </article>)}
      <details>
        <summary>Findings by source</summary>
        <h4>Original draft</h4>
        {!outcomes.length && <p className="muted">No original findings were recorded.</p>}
        {outcomes.map(({ finding, source, state }) => <div key={source + finding.id} className="outcome">
          <span className={'outcome-state ' + state}>{outcomeLabels[state]}</span>
          <FindingCard finding={finding} source={source} audit={before} currency={brief.currency} />
        </div>)}
        <h4>Revised plan</h4>
        {!after.findings.length && !after.review?.findings.length && <p className="muted">No revised findings have been recorded.</p>}
        {after.findings.map(finding => <FindingCard key={finding.id} finding={finding} source="Programmatic check" audit={after} currency={brief.currency} />)}
        {after.review?.findings.map(finding => <FindingCard key={finding.id} finding={finding} source="Devil’s Advocate" audit={after} currency={brief.currency} />)}
      </details>
    </>}
    <button type="button" className="text-button" onClick={onAudit}>View findings and evidence <span aria-hidden="true">→</span></button>
  </section>;
}

export function AuditPanel({ audits, brief, status, headingRef }: {
  audits: Audit[]; brief: Brief; status?: string; headingRef?: Ref<HTMLHeadingElement>;
}) {
  const [before, after] = audits;
  const outcomes = originalOutcomes(before, after);
  return <section className="panel" aria-labelledby="audit-heading">
    <h2 id="audit-heading" ref={headingRef} tabIndex={-1}>Review and corrections</h2>
    <p className="muted">{after ? 'Compare the original draft with the revised plan and its independent re-review.' :
      status === 'reviewed' ? 'The initial plan passed review. No revision was needed.' :
        'Programmatic checks and independent reviewer findings appear here as they complete.'}</p>
    {after && <ReviewComparison before={before} after={after} currency={brief.currency} finished={Boolean(status)} />}
    <h3>Original findings</h3>
    {!outcomes.length && <p className="muted">No issues were recorded on the original draft.</p>}
    {outcomes.map(({ finding, source, state, evidence }) => <div className="outcome" key={source + finding.id}>
      <span className={'outcome-state ' + state}>{outcomeLabels[state]}</span>
      <FindingCard finding={finding} source={source} audit={before} currency={brief.currency} />
      {evidence && <p className="outcome-evidence">{displayNarrative(reviewerText(evidence, finding.category), brief.currency)}</p>}
      {state === 'unverified' && <p className="outcome-evidence">An independent resolution was not recorded.</p>}
    </div>)}
    {after && <><h3>Revised plan findings</h3>
      {!after.findings.length && !after.review?.findings.length && <p className="muted">
        {after.review ? 'No new issues were recorded on the revised plan.' :
          status ? 'Independent re-review did not complete.' : 'Independent re-review is pending.'}</p>}
      {after.findings.map(finding => <FindingCard key={finding.id} finding={finding} source="Programmatic check" audit={after} currency={brief.currency} />)}
      {after.review?.findings.map(finding => <FindingCard key={finding.id} finding={finding} source="Devil’s Advocate" audit={after} currency={brief.currency} />)}
      <Changes before={before} after={after} brief={brief} />
    </>}
  </section>;
}
