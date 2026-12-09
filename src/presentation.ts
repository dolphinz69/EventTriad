import type { Audit, Finding, Plan } from '../server/contracts';
import { MAX_PROGRAMMATIC_FINDINGS } from './planning-limits';

export const phases = ['pre-event', 'event-day', 'post-event'] as const;
export const phaseNames = { 'pre-event': 'Pre-event', 'event-day': 'Event day', 'post-event': 'Post-event' };

export function money(amount: number, currency: string) {
  return new Intl.NumberFormat('en-SG', { style: 'currency', currency,
    currencyDisplay: 'code', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount / 100)
    .replace(/\u00a0/g, ' ');
}

export function resourceLabel(id: string) {
  const label = id.replace(/^(res|resource)[_-]/i, '').replace(/([a-z])([A-Z])/g, '$1 $2');
  return label.split(/[_\s-]+/).filter(Boolean).map(word =>
    word.length <= 3 && ['av', 'it', 'vip'].includes(word.toLowerCase()) ? word.toUpperCase() :
      word[0].toUpperCase() + word.slice(1)).join(' ');
}

export function displayNarrative(text: string, currency: string) {
  return text.replace(/\b([\d,]+)\s+minor units?(?:\s+of\s+(?:SGD|INR|USD))?(?:\s*\((?:SGD|INR|USD)\s*[\d,.]+\))?/gi,
    (match, digits: string) => {
      const amount = Number(digits.replace(/,/g, ''));
      return Number.isSafeInteger(amount) ? money(amount, currency) : match;
    })
    .replace(/\b(?:res|resource)_[a-z0-9_]+\b/gi, resourceLabel);
}

function sameIssue(a: Finding, b: Finding) {
  return a.category === b.category && a.affectedItemIds.length === b.affectedItemIds.length &&
    [...a.affectedItemIds].sort().join('|') === [...b.affectedItemIds].sort().join('|');
}

function sameReviewerIssue(a: Finding, b: Finding) {
  return a.category === b.category && (a.id === b.id ||
    (a.affectedItemIds.length > 0 && sameIssue(a, b)));
}

export function originalOutcomes(before: Audit, after?: Audit) {
  const checks = before.findings.map(finding => {
    const persists = !after || after.findings.some(current => sameIssue(finding, current));
    const reportedOpen = after?.plan.changes.some(item => item.findingId === finding.id && item.status === 'open');
    // Absence from a capped list is not evidence that the check passed.
    const uncertain = reportedOpen || (after && mayOmitFindings(after));
    return { finding, source: 'Programmatic check',
      state: persists ? 'open' as const : uncertain ? 'unverified' as const : 'resolved' as const,
      evidence: !persists && !uncertain ? 'The revised plan passed this programmatic check.' : undefined,
    };
  });
  const reviews = (before.review?.findings ?? []).map(finding => {
    const recheck = after?.review?.priorFindings.find(item => item.findingId === finding.id);
    // A downgraded warning is still visible, but does not reopen a resolved blocker.
    const repeated = after?.review?.findings.find(current => sameReviewerIssue(finding, current) &&
      (finding.severity === 'warning' || current.severity === 'blocking'));
    const state: 'resolved' | 'open' | 'unverified' = repeated ? 'open' : recheck?.status ?? (after ? 'unverified' : 'open');
    return { finding, source: 'Devil’s Advocate', state, evidence: repeated?.evidence ?? recheck?.evidence };
  });
  return [...checks, ...reviews];
}

export function mayOmitFindings(audit: Audit) {
  // Legacy audits did not distinguish reaching the limit from exceeding it.
  return audit.findingsTruncated ?? audit.findings.length >= MAX_PROGRAMMATIC_FINDINGS;
}

export function blockerCount(audit: Audit) {
  return audit.findings.length + (audit.review?.findings.filter(finding => finding.severity === 'blocking').length ?? 0);
}

export function issueCounts(before: Audit, after?: Audit) {
  const outcomes = originalOutcomes(before, after);
  const newChecks = after?.findings.filter(current => !before.findings.some(previous => sameIssue(previous, current)));
  const newReviews = after?.review?.findings.filter(current =>
    !before.review?.findings.some(previous => sameReviewerIssue(previous, current)));
  return {
    identified: outcomes.length + (newChecks?.length ?? 0) + (newReviews?.length ?? 0),
    resolved: outcomes.filter(item => item.state === 'resolved').length,
  };
}

export function remainingBlockers(before: Audit, after?: Audit) {
  if (!after) return blockerCount(before);
  const carried = originalOutcomes(before, after).filter(item =>
    item.source === 'Devil’s Advocate' && item.finding.severity === 'blocking' && item.state !== 'resolved' &&
    !after.review?.findings.some(current => current.severity === 'blocking' && sameReviewerIssue(item.finding, current)));
  const unmatchedOpenChecks = after.plan.changes.filter(change => change.status === 'open' &&
    before.findings.some(finding => finding.id === change.findingId &&
      !after.findings.some(current => sameIssue(finding, current))));
  return blockerCount(after) + carried.length + (mayOmitFindings(after) ? 0 : unmatchedOpenChecks.length);
}

export function allocations(plan: Plan, totals: NonNullable<Audit['totals']>) {
  const amounts = new Map<string, number>();
  for (const item of plan.budgetItems) {
    const category = item.category.trim();
    amounts.set(category, (amounts.get(category) ?? 0) + totals.lines[item.id]);
  }
  return [...amounts].sort((a, b) => b[1] - a[1]);
}

export function reviewerText(text: string, category: Finding['category']) {
  const currency = /(?:\b(?:SGD|USD|INR)\s*\d|[$₹]\s*\d|\d[\d,. ]*\s+(?:SGD|USD|INR|minor units))/i;
  if (category !== 'budget' && !currency.test(text)) return text;
  // Keep qualitative findings. All monetary figures come from the validated budget.
  return text.split(/(?<=[.!?])\s+/).map(sentence => sentence.trim())
    .filter(sentence => sentence && !currency.test(sentence) && (category !== 'budget' || !/\d/.test(sentence))).join(' ') ||
    'See the calculated budget and the affected items for this review finding.';
}
