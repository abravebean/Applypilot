/** A company's page as HTML: drawn in the browser for any company, and at build time for the pages search engines read. */
import { manyOld, manyReposted, type CompanyFacts } from './company.ts';
import { logoBadge, rowHtml } from './render.ts';
import { companyUrl, esc, FIELD_LABELS, formatPay } from './shared.ts';

export interface CompanyPageOpts {
  base: string;
  day: string;
  /** Jobs the visitor already marked, by id (browser only). */
  tracked?: Record<string, { state: Parameters<typeof rowHtml>[4] } | undefined>;
  /** Where another company's page is; the page built in the browser unless told otherwise. */
  linkTo?: (name: string) => string;
}

const fmt = (n: number) => n.toLocaleString('en-US');
const jobsWord = (n: number) => `${fmt(n)} ${n === 1 ? 'job' : 'jobs'}`;

function factRows(c: CompanyFacts, listUrl: (more?: string) => string): string {
  const rows: Array<[label: string, html: string, note?: string]> = [['Open jobs', c.jobs ? `${fmt(c.jobs)}${c.dated ? ` <span class="muted">(${fmt(c.recent)} new this month)</span>` : ''}` : 'None in the US right now']];
  if (c.pay) rows.push(['Usual pay', esc(formatPay(c.pay))]);
  else if (c.jobs) rows.push(['Usual pay', c.paid ? 'Too few jobs list it' : 'Not listed']);
  if (c.people) rows.push(['Size', `${esc(c.people)} people`]);
  if (c.fields.length) rows.push(['Hires for', c.fields.map(([f, n]) => `<a href="${esc(listUrl(`&field=${f}`))}">${esc(FIELD_LABELS[f])}</a> <span class="muted">${fmt(n)}</span>`).join(', ')]);
  if (c.places.length) rows.push(['Where', c.places.map(([p, n]) => `<a href="${esc(listUrl(`&place=${encodeURIComponent(p)}`))}">${esc(p)}</a> <span class="muted">${fmt(n)}</span>`).join(' · ')]);
  if (c.remote) rows.push(['Remote', `<a href="${esc(listUrl('&workplace=remote'))}">${jobsWord(c.remote)}</a>`]);
  return `<dl class="facts">${rows.map(([k, v, note]) => `<div><dt>${k}</dt><dd>${v}${note ? `<small class="fact-note">${esc(note)}</small>` : ''}</dd></div>`).join('')}</dl>`;
}

/** Counts, and why they can be normal: a long-open job is not proof of anything. */
function ageHtml(c: CompanyFacts): string {
  const lines: string[] = [];
  if (c.old) lines.push(`${jobsWord(c.old)} over 60 days old, left out here`);
  if (c.reposted) lines.push(`${jobsWord(c.reposted)} posted again`);
  if (!lines.length) return '';
  const flag = manyOld(c) || manyReposted(c);
  return `<section aria-labelledby="age-h"><h2 id="age-h">Old and repeated jobs</h2>
<p${flag ? ' class="age-flag"' : ''}>${esc(lines.join(' · '))}.${flag ? ' <strong>Apply to the newest first.</strong>' : ''}</p></section>`;
}

function similarHtml(c: CompanyFacts, base: string, linkTo: (name: string) => string): string {
  if (!c.similar.length) return '';
  return `<section aria-labelledby="like-h"><h2 id="like-h">Similar companies</h2>
<ul class="like-list">${c.similar.map((s) => `<li><a href="${esc(linkTo(s.name))}">${logoBadge({ company: s.name, ...(s.logo ? { logo: s.logo } : {}) }, base)}<span><b>${esc(s.name)}</b><small>${jobsWord(s.jobs)}</small></span></a></li>`).join('')}</ul></section>`;
}

/** Everything inside a company's page. */
export function companyHtml(c: CompanyFacts, o: CompanyPageOpts): string {
  const { base, day } = o;
  const listUrl = (more = '') => `${base}?company=${encodeURIComponent(c.name)}${more}&sort=new`;
  const all = c.jobs ? listUrl() : listUrl('&region=any');
  const total = c.jobs || c.abroad;
  return `<p class="crumbs"><a href="${base}companies/">← All companies</a></p>
<header class="job-head">${logoBadge({ company: c.name, ...(c.logo ? { logo: c.logo } : {}) }, base).replace('class="logo', 'class="logo big')}<div><h1>${esc(c.name)}</h1></div></header>
${c.about ? `<figure class="own-words"><blockquote>${esc(c.about)}</blockquote><figcaption>In its own words</figcaption></figure>` : ''}
<p class="job-actions"><a class="btn solid big" href="${esc(all)}">See ${total === 1 ? 'its open job' : `all ${jobsWord(total)}`}</a></p>
${factRows(c, listUrl)}
<section aria-labelledby="new-h"><h2 id="new-h">Newest jobs</h2><ol class="rows own">${c.newest.map((j) => rowHtml(j, day, base, undefined, o.tracked?.[j.id]?.state)).join('')}</ol></section>
${ageHtml(c)}
${similarHtml(c, base, o.linkTo ?? ((n) => companyUrl(base, n)))}`;
}
