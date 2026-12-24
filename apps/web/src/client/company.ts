/** A company's page: what it does in its own words, its open jobs, the pay it lists, how old its postings are, and others like it. */
import { askedEarly } from './asked.ts';
import type { CompanyFacts } from '../company.ts';
import { companyHtml } from '../company-html.ts';
import { canUnpack, companyPackOf, fromPack } from '../shared.ts';
import { boot, getTracked } from './local.ts';

const { base, day } = boot();
const root = document.getElementById('company')!;
const name = new URLSearchParams(location.search).get('name') ?? '';

function render(c: CompanyFacts) {
  document.title = `${c.name}: jobs and pay · ApplyPilot`;
  root.innerHTML = companyHtml(c, { base, day, tracked: getTracked() });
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
