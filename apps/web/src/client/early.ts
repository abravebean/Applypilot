// Runs first on a job's or a company's page: asks for its facts at once, while the page's own script is still arriving.
import { companyPackOf, packOf, SITE_JOB_ID } from '../packs.ts';

const asked = new URLSearchParams(location.search);
const [id, name] = [asked.get('id') ?? '', asked.get('name') ?? ''];
const file = SITE_JOB_ID.test(id) ? packOf(id) : name ? companyPackOf(name) : '';
if (file) {
  const link = document.createElement('link');
  link.rel = 'preload';
  link.as = 'fetch';
  link.crossOrigin = 'anonymous'; // as `fetch` asks, so the browser uses this answer for it
  link.href = `${(JSON.parse(document.getElementById('boot')!.textContent!) as { base: string }).base}${file}`;
  document.head.append(link);
}
