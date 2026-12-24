/** A company's page: what it does in its own words, its open jobs, the pay it lists, how old its postings are, and others like it. */
import { askedEarly } from './asked.ts';
import { manyOld, manyReposted, type CompanyFacts } from '../company.ts';
import { logoBadge, rowHtml } from '../render.ts';
import { canUnpack, companyPackOf, companyUrl, esc, FIELD_LABELS, formatPay, fromPack } from '../shared.ts';
import { boot, getTracked } from './local.ts';

const { base, day } = boot();
const root = document.getElementById('company')!;
const name = new URLSearchParams(location.search).get('name') ?? '';

const fmt = (n: number) => n.toLocaleString('en-US');
const jobsWord = (n: number) => `${fmt(n)} ${n === 1 ? 'job' : 'jobs'}`;
/** The jobs list with only this company's jobs. */
const listUrl = (more = '') => `${base}?company=${encodeURIComponent(name)}${more}&sort=new`;

function factRows(c: CompanyFacts): string {
  const rows: Array<[label: string, html: string, note?: string]> = [['Open jobs', c.jobs ? `${fmt(c.jobs)}${c.dated ? ` <span class="muted">(${fmt(c.recent)} from the last 30 days)</span>` : ''}` : 'None in the US right now']];
  if (c.pay) rows.push(['Usual pay', esc(formatPay(c.pay)), `The middle half of the ${fmt(c.pay.jobs)} jobs that list pay ${c.pay.period === 'hour' ? 'by the hour' : 'by the year'}.`]);
  else if (c.jobs) rows.push(['Usual pay', c.paid ? 'Too few jobs list it' : 'Not listed']);
  if (c.people) rows.push(['Size', `${esc(c.people)} people`, 'As its own postings say.']);
  if (c.fields.length) rows.push(['Hires for', c.fields.map(([f, n]) => `<a href="${esc(listUrl(`&field=${f}`))}">${esc(FIELD_LABELS[f])}</a> <span class="muted">${fmt(n)}</span>`).join(', ')]);
  if (c.places.length) rows.push(['Where', c.places.map(([p, n]) => `<a href="${esc(listUrl(`&place=${encodeURIComponent(p)}`))}">${esc(p)}</a> <span class="muted">${fmt(n)}</span>`).join(' · ')]);
  if (c.remote) rows.push(['Remote', `<a href="${esc(listUrl('&workplace=remote'))}">${jobsWord(c.remote)}</a>`]);
  return `<dl class="facts">${rows.map(([k, v, note]) => `<div><dt>${k}</dt><dd>${v}${note ? `<small class="fact-note">${esc(note)}</small>` : ''}</dd></div>`).join('')}</dl>`;
}

/** Counts, and why they can be normal: a long-open job is not proof of anything. */
function ageHtml(c: CompanyFacts): string {
  const lines: string[] = [];
  if (c.old) lines.push(`${jobsWord(c.old)} on its own job page ${c.old === 1 ? 'was' : 'were'} posted over 60 days ago. We leave ${c.old === 1 ? 'it' : 'them'} out of our list.`);
  if (c.reposted) lines.push(`${jobsWord(c.reposted)} came down and went up again with the same title and place.`);
  if (!lines.length) return '';
  const flag = manyOld(c) || manyReposted(c);
  return `<section aria-labelledby="age-h"><h2 id="age-h">Old and repeated jobs</h2>
${flag ? `<p class="age-flag"><strong>${manyOld(c) ? 'Many of its jobs were posted long ago.' : 'It often puts the same jobs up again.'}</strong> Some companies hire for the same job all year, so this can be normal. Apply to the newest ones first.</p>` : ''}
<ul>${lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul></section>`;
}

function similarHtml(c: CompanyFacts): string {
  if (!c.similar.length) return '';
  return `<section aria-labelledby="like-h"><h2 id="like-h">Companies like this one</h2>
<ul class="like-list">${c.similar.map((s) => `<li><a href="${esc(companyUrl(base, s.name))}">${logoBadge({ company: s.name, ...(s.logo ? { logo: s.logo } : {}) }, base)}<span><b>${esc(s.name)}</b><small>Also hires: ${esc(s.roles.slice(0, 2).join(', '))}</small><small>${jobsWord(s.jobs)}</small></span></a></li>`).join('')}</ul></section>`;
}

function render(c: CompanyFacts) {
  document.title = `${c.name}: jobs and pay · ApplyPilot`;
  const tracked = getTracked();
  const all = c.jobs ? listUrl() : listUrl('&region=any');
  const total = c.jobs || c.abroad;
  root.innerHTML = `<p class="crumbs"><a href="${base}companies/">← All companies</a></p>
<header class="job-head">${logoBadge({ company: c.name, ...(c.logo ? { logo: c.logo } : {}) }, base).replace('class="logo', 'class="logo big')}<div><h1>${esc(c.name)}</h1></div></header>
${c.about ? `<figure class="own-words"><blockquote>${esc(c.about)}</blockquote><figcaption>From its own job postings</figcaption></figure>` : ''}
<p class="job-actions"><a class="btn solid big" href="${esc(all)}">See ${total === 1 ? 'its open job' : `all ${jobsWord(total)}`}</a></p>
${factRows(c)}
<section aria-labelledby="new-h"><h2 id="new-h">Newest jobs</h2><ol class="rows">${c.newest.map((j) => rowHtml(j, day, base, undefined, tracked[j.id]?.state)).join('')}</ol></section>
${ageHtml(c)}
${similarHtml(c)}`;
}

const missing = (title: string, text: string) => (root.innerHTML = `<h1>${title}</h1><p>${text} <a href="${base}companies/">All companies</a></p>`);

async function load() {
  if (!name) return missing('Company not found', 'Pick one from the list.');
  if (!canUnpack()) return missing('This browser is too old to show companies', 'Update it, or open this page in another browser.');
  try {
    const res = await askedEarly(base + companyPackOf(name));
    if (!res.ok && res.status !== 404) throw new Error(String(res.status));
    const facts = res.ok ? await fromPack<CompanyFacts>(res, name) : null;
    if (facts) render(facts);
    else missing('No open jobs here now', 'This company has no jobs on ApplyPilot today, or the link is wrong.');
  } catch {
    missing('Couldn’t load this company', 'Check your connection and refresh.');
  }
}

void load();
