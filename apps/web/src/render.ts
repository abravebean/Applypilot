/** HTML pieces shared by the build (first page, rendered ahead of time) and the browser. */
import { INSURANCE_LABEL, INSURANCE_NOTE, sellsInsurance } from './insurance-sales.ts';
import { minutesLabel } from '@applypilot/core/apply/form-time.ts';
import { companyUrl, esc, FIELD_LABELS, FLAG, formatPay, jobType, lacksText, locationLabel, minutesToApply, postedLabel, type Job } from './shared.ts';

export function initials(company: string): string {
  const w = company.replace(/[^A-Za-z0-9 ]/g, ' ').trim().split(/\s+/);
  return ((w[0]?.[0] ?? '?') + (w[1]?.[0] ?? '')).toUpperCase();
}

/** A stable soft colour per company for its initials badge (shown when no logo is known). */
export function hue(company: string): number {
  let h = 0;
  for (const c of company) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
}

/**
 * The company badge: its own logo (saved from its job board, served from this site) or its initials. Rows ranked by
 * the visitor's resume never ask for a logo's own file: which images a page asks for would tell the host how the resume
 * matched. They name it instead, and `fillLogos` takes the picture from one file that holds them all.
 */
export function logoBadge(j: Pick<Job, 'company' | 'logo'>, base: string, allowImage = true): string {
  if (allowImage && j.logo) return `<span class="logo img" aria-hidden="true"><img src="${base}logos/${esc(j.logo)}" alt="" width="28" height="28" loading="lazy" decoding="async"></span>`;
  return `<span class="logo"${j.logo ? ` data-logo="${esc(j.logo)}"` : ''} style="--h:${hue(j.company)}" aria-hidden="true">${esc(initials(j.company))}</span>`;
}

/** Companies on the companies page before "Show more": the page held all 28,000 at once, 5 MB that froze a phone. */
export const COMPANIES_AT_ONCE = 200;
/** A row of the companies page. */
/** A company in the list of companies: its name, its jobs, whether they are all abroad, and its logo's file. */
export type CompanyRow = readonly [name: string, jobs: number, abroad?: 0 | 1, logo?: string];
export const companyRowHtml = ([name, jobs, abroad, logo]: CompanyRow, base: string, href = companyUrl(base, name), allowImage = true): string =>
  `<li><a href="${esc(href)}">${logoBadge({ company: name, ...(logo ? { logo } : {}) }, base, allowImage)}${esc(name)}</a><span class="n">${jobs.toLocaleString('en-US')}${abroad ? ' abroad' : ''}</span></li>`;

/** Said wherever a time is shown. */
export const TIME_NOTE = 'Our estimate, from the questions this form requires and with your resume ready';

export function rowHtml(j: Job, today: string, base: string, match?: { score: number; full: boolean; why?: string }, state?: 'saved' | 'applied' | 'interview' | 'offer' | 'closed', asks: readonly string[] = [], buttons?: 'on' | 'wait', near?: { place: string; miles: number } | null, start?: { said: string; age?: number; more: number }): string {
  const pay = formatPay(j.pay, j.flags);
  const badge = match
    ? `<span class="match ${match.score >= 70 ? 'hi' : match.score >= 50 ? 'mid' : 'lo'}" title="${match.full ? 'Match from the full posting' : 'Quick estimate from the title and listed skills'}">${match.score}%</span>`
    : '';
  const mark = state ? `<span class="mark ${state}">${{ applied: 'Applied', interview: 'Interview', saved: 'Saved', offer: 'Offer', closed: 'Not selected' }[state]}</span>` : '';
  // Found by a skill the posting asks for, not by its title: say which, so the result makes sense.
  const why = asks.length ? `<span class="asks">Asks for ${esc(asks.slice(0, 2).join(', '))}</span>` : '';
  // What a visitor should know before opening it, in the posting's own terms.
  const catches = [(j.flags ?? 0) & FLAG.checkFirst ? ['Worth checking first', 'The posting asks for something to check before you share details or money. The job page says what'] : null, (j.flags ?? 0) & FLAG.ifWon ? ['Starts if a contract is won', 'The posting says this job depends on a contract the company hasn\u2019t won yet'] : null, (j.flags ?? 0) & FLAG.commission ? ['Commission only', 'The posting says pay is all commission'] : null, (j.flags ?? 0) & FLAG.notAllBase ? ['Not all base pay', 'The posting says this is what you could make in all, not the base pay'] : null, (j.flags ?? 0) & FLAG.unnamed ? ['Employer not named', 'A recruiter or job site posted this for a company it doesn\u2019t name'] : null, sellsInsurance(j) ? [INSURANCE_LABEL, INSURANCE_NOTE] : null]
    .filter((x) => x !== null)
    .map(([label, more]) => `<span class="asks" title="${esc(more!)}">${esc(label!)}</span>`)
    .join('');
  const note = catches ? catches : !why && lacksText(j) ? '<span class="asks notext" title="This company\u2019s job list has no description. The full text is on the company\u2019s page.">Details on company page</span>' : '';
  // Why the match is what it is, from the resume's own titles, skills and years (`whyFits`).
  const fit = match?.why ? `<span class="fit">${esc(match.why)}</span>` : '';
  // On the lists for people starting out: the posting's own words that put it there (starters.ts).
  const said = start ? `${start.age ? `<span class="fit"><b>Hires at ${start.age}+</b></span>` : ''}${start.said && (!start.age || /\b(?:18|21|eighteen|permit|depend\w*)\b/i.test(start.said)) ? `<q class="said">${esc(start.said)}</q>` : ''}${start.more ? `<span class="said">+${start.more.toLocaleString('en-US')} more like this</span>` : ''}` : '';
  const minutes = minutesToApply(j);
  const name = `${j.title} at ${j.company}`;
  // Moved past Saved, the job is managed on My jobs. Built ahead of time ('wait'), they are off until the list is in.
  const off = buttons === 'wait' ? ' disabled' : '';
  const acts = buttons
    ? `<span class="row-acts">${!state || state === 'saved' ? `<button type="button" class="row-act" data-save="${esc(j.id)}" aria-pressed="${state === 'saved'}" aria-label="Save ${esc(name)}" title="Save"${off}>${state === 'saved' ? '★' : '☆'}</button>` : ''}<button type="button" class="row-act" data-hide="${esc(j.id)}" aria-label="Not for me: hide ${esc(name)}" title="Not for me"${off}>✕</button></span>`
    : '';
  return `<li class="row f-${j.field}${buttons ? ' has-acts' : ''}"><a class="row-link" href="${base}job/?id=${esc(j.id)}">
<span class="c-role">${logoBadge(j, base, !match)}<span class="role-text"><span class="title">${esc(j.title)}</span><span class="sub"><span class="cat">${esc(FIELD_LABELS[j.field])}</span>${mark}${why}${note}${minutes ? `<span class="time" title="${TIME_NOTE}">${minutesLabel(minutes)} to apply</span>` : ''}</span>${fit}${said}</span></span>
<span class="c-company">${esc(j.company)}</span>
<span class="c-loc">${esc(locationLabel(j, near?.place))}${near && near.miles >= 1 ? ` <span class="away">${Math.round(near.miles)} mi away</span>` : ''}${j.workplace !== 'onsite' && !/remote|hybrid/i.test(j.location) ? ` <span class="wp">${j.workplace === 'remote' ? 'Remote' : 'Hybrid'}</span>` : ''}</span>
${jobType(j) ? `<span class="c-type">${jobType(j)}</span>` : ''}
<span class="c-pay">${pay ? esc(pay) : '<span class="none">Pay not listed</span>'}</span>
<span class="c-posted${j.posted ? '' : ' undated'}">${postedLabel(j.posted, today)}${badge}</span>
</a>${acts}</li>`;
}

/** "Same job in 12 more places"; a company that posts it again for the same town has more openings, not more places. */
function moreLabel(j: Job, rest: readonly Job[]): string {
  const n = rest.length;
  const places = new Set(rest.filter((r) => r.moreLocations || r.location !== j.location).map((r) => `${r.location}|${r.moreLocations}`)).size;
  const count = (k: number, one: string) => `${k.toLocaleString('en-US')} more ${one}${k === 1 ? '' : 's'}`;
  if (places === n) return `Same job in ${count(n, 'place')}`;
  return places ? `Same job, ${count(n, 'opening')}, some in other places` : `Same job here, ${count(n, 'opening')}`;
}

/** Under a job the company posts more than once: how many more, and a button that lists them ('wait': before the list is in). */
export const moreHtml = (j: Job, rest: readonly Job[], state: 'open' | 'shut' | 'wait' | 'text'): string => {
  const label = moreLabel(j, rest);
  if (state === 'text') return `<li class="row-more">${label}</li>`;
  return `<li class="row-more"><button type="button" data-same="${esc(j.id)}" aria-expanded="${state === 'open'}"${state === 'wait' ? ' disabled' : ''}>${label}<span class="sr">: ${esc(j.title)} at ${esc(j.company)}</span></button></li>`;
};

/** Where a job was that the visitor just hid: says so, with the way back. */
export const hiddenRowHtml = (j: Job, why: ReadonlyArray<{ id: string; label: string }> = []): string =>
  `<li class="row row-hidden"><span>Hidden: ${esc(j.title)} at ${esc(j.company)}</span> <button type="button" class="linkish" data-unhide="${esc(j.id)}">Undo</button>${
    why.length ? `<div class="why-not" role="group" aria-label="Why not? Pick one to see fewer like it"><b>Why not?</b>${why.map((w) => ` <button type="button" class="qchip" data-why="${w.id}" data-job="${esc(j.id)}">${esc(w.label)}</button>`).join('')}</div>` : ''
  }</li>`;
