/** HTML pieces shared by the build (first page, rendered ahead of time) and the browser. */
import { esc, FIELD_LABELS, formatPay, jobType, lacksText, locationLabel, postedLabel, type Job } from './shared.ts';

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
 * the visitor's resume never load logos: which images a page asks for would tell the host how the resume matched.
 */
export function logoBadge(j: Pick<Job, 'company' | 'logo'>, base: string, allowImage = true): string {
  if (allowImage && j.logo) return `<span class="logo img" aria-hidden="true"><img src="${base}logos/${esc(j.logo)}" alt="" width="28" height="28" loading="lazy" decoding="async"></span>`;
  return `<span class="logo" style="--h:${hue(j.company)}" aria-hidden="true">${esc(initials(j.company))}</span>`;
}

export function rowHtml(j: Job, today: string, base: string, match?: { score: number; full: boolean }, state?: 'saved' | 'applied' | 'interview' | 'offer' | 'closed', asks: readonly string[] = []): string {
  const pay = formatPay(j.pay);
  const badge = match
    ? `<span class="match ${match.score >= 70 ? 'hi' : match.score >= 50 ? 'mid' : 'lo'}" title="${match.full ? 'Match from the full posting' : 'Quick estimate from the title and listed skills'}">${match.score}%</span>`
    : '';
  const mark = state ? `<span class="mark ${state}">${{ applied: 'Applied', interview: 'Interview', saved: 'Saved', offer: 'Offer', closed: 'Not selected' }[state]}</span>` : '';
  // Found by a skill the posting asks for, not by its title: say which, so the result makes sense.
  const why = asks.length ? `<span class="asks">Asks for ${esc(asks.slice(0, 2).join(', '))}</span>` : '';
  const note = !why && lacksText(j) ? '<span class="asks notext" title="This company\u2019s job list has no description. The full text is on the company\u2019s page.">Details on company page</span>' : '';
  return `<li class="row"><a class="row-link" href="${base}job/?id=${esc(j.id)}">
<span class="c-role">${logoBadge(j, base, !match)}<span class="role-text"><span class="title">${esc(j.title)}</span><span class="sub">${esc(FIELD_LABELS[j.field])}${mark}${why}${note}</span></span></span>
<span class="c-company">${esc(j.company)}</span>
<span class="c-loc">${esc(locationLabel(j))}${j.workplace !== 'onsite' && !/remote|hybrid/i.test(j.location) ? ` <span class="wp">${j.workplace === 'remote' ? 'Remote' : 'Hybrid'}</span>` : ''}</span>
<span class="c-type">${jobType(j)}</span>
<span class="c-pay">${pay ? esc(pay) : '<span class="none">—</span>'}</span>
<span class="c-posted">${postedLabel(j.posted, today)}${badge}</span>
</a></li>`;
}
