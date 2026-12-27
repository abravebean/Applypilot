// Companies page: the companies with the most jobs are in the page; the rest of the names arrive once someone looks for
// one or asks for more. Finding happens here, so the site never learns which company was typed.
import { dataUrl, fetchAgain } from '../data-file.ts';
import { COMPANIES_AT_ONCE, companyRowHtml, type CompanyRow } from '../render.ts';
import { boot } from './local.ts';
import { fillLogos } from './logos.ts';

type Company = CompanyRow;
const { base } = boot();
const q = document.querySelector<HTMLInputElement>('#cq')!;
const list = document.querySelector<HTMLUListElement>('#company-list')!;
const said = document.querySelector<HTMLElement>('#cq-said')!;
const more = document.querySelector<HTMLButtonElement>('#more-companies')!;
const atFirst = said.textContent;

/** "Macy’s" is found by "macys", "Johnson & Johnson" by "johnson johnson". */
const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[^\p{L}\p{N}]+/gu, '');
let names: Promise<Array<{ company: Company; key: string }>> | null = null;
const readNames = () =>
  (names ??= fetchAgain(dataUrl(base, 'data/companies.js'))
    .then((r) => (r.ok ? (r.json() as Promise<Company[]>) : Promise.reject(new Error(String(r.status)))))
    .then((all) => all.map((company) => ({ company, key: plain(company[0]) }))));

let shown = COMPANIES_AT_ONCE;
let asked = 0;
async function draw() {
  const mine = ++asked;
  const typed = q.value.trim();
  const key = plain(typed);
  let all;
  try {
    all = await readNames();
  } catch {
    names = null; // the next key tries again
    if (mine === asked) said.textContent = 'Couldn’t load the companies. Check your connection and try again.';
    return;
  }
  if (mine !== asked) return; // typed on meanwhile
  // A name that starts with what was typed comes before one that only holds it.
  const found = typed ? [...all.filter((c) => key && c.key.startsWith(key)), ...all.filter((c) => key && c.key.indexOf(key) > 0)] : all;
  list.innerHTML = found.slice(0, shown).map((c) => companyRowHtml(c.company, base, undefined, false)).join('');
  fillLogos(list, base);
  more.hidden = found.length <= shown;
  said.textContent = !typed ? atFirst : found.length ? `${found.length.toLocaleString('en-US')} ${found.length === 1 ? 'company' : 'companies'}` : `No company called “${typed}” has jobs here now.`;
}
q.addEventListener('focus', () => void readNames().catch(() => (names = null)), { once: true });
q.addEventListener('input', () => {
  shown = COMPANIES_AT_ONCE;
  void draw();
});
more.addEventListener('click', async () => {
  const from = shown;
  shown += COMPANIES_AT_ONCE;
  await draw();
  list.querySelectorAll('a')[from]?.focus({ preventScroll: true }); // the first new one, for people who use the keyboard
});
if (q.value) void draw(); // typed before this loaded, or kept by the Back button
