/** A company's page: what it does in its own words, its open jobs, the pay it lists, how old its postings are, and others like it. */
import { readPack } from './asked.ts';
import type { CompanyFacts } from '../company.ts';
import { companyHtml } from '../company-html.ts';
import { canUnpack, companyPackOf } from '../shared.ts';
import { boot, getHiddenCompanies, getTracked, setHiddenCompanies } from './local.ts';

const { base, day } = boot();
const root = document.getElementById('company')!;
const name = new URLSearchParams(location.search).get('name') ?? '';

function render(c: CompanyFacts) {
  document.title = `${c.name}: jobs and pay · ApplyPilot`;
  root.innerHTML = companyHtml(c, { base, day, tracked: getTracked() });
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn ghost big';
  const draw = () => (btn.textContent = getHiddenCompanies().includes(c.name) ? 'Show its jobs again' : 'Hide this company');
  btn.addEventListener('click', () => {
    const others = getHiddenCompanies().filter((x) => x !== c.name);
    setHiddenCompanies(getHiddenCompanies().includes(c.name) ? others : [...others, c.name]);
    draw();
  });
  draw();
  root.querySelector('.job-actions')?.append(' ', btn);
}

const missing = (title: string, text: string) => (root.innerHTML = `<h1>${title}</h1><p>${text} <a href="${base}companies/">All companies</a></p>`);

async function load() {
  if (!name) return missing('Company not found', 'Pick one from the list.');
  if (!canUnpack()) return missing('This browser is too old to show companies', 'Update it, or open this page in another browser.');
  try {
    const facts = await readPack<CompanyFacts>(base, companyPackOf(name), name);
    if (facts) render(facts);
    else missing('No open jobs here now', 'This company has no jobs on ApplyPilot today, or the link is wrong.');
  } catch {
    missing('Couldn’t load this company', 'Check your connection and refresh.');
  }
}

void load();
