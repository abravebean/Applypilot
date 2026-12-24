// Runs first on a job's or a company's page: asks for its facts at once, while the page's own script is still arriving.
// A plain request, not a preload link: Safari doesn't give a preload's answer to `fetch`, so it asked twice.
import { companyPackOf, packOf, SITE_JOB_ID } from '../packs.ts';

const query = new URLSearchParams(location.search);
const [id, name] = [query.get('id') ?? '', query.get('name') ?? ''];
const file = SITE_JOB_ID.test(id) ? packOf(id) : name ? companyPackOf(name) : '';
if (file) {
  const url = `${(JSON.parse(document.getElementById('boot')!.textContent!) as { base: string }).base}${file}`;
  const answer = fetch(url);
  answer.catch(() => {}); // the page's script reads it and says what went wrong
  window.askedEarly = { url, answer };
}
