/**
 * Draws the pictures a shared link shows (static/share*.png, 1200 by 630) and the extension page's screenshot.
 * Run after changing the wording or the look: node scripts/share-images.ts. Needs the Inter font installed.
 * The jobs in them are made up, and no number is drawn that could go out of date.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const out = join(import.meta.dirname, '../static');
const row = (title: string, sub: string, end: string, cls = '') => `<div class="row ${cls}"><div><b>${title}</b><small>${sub}</small></div>${end}</div>`;
const score = (n: number) => `<i class="score">${n}%</i>`;
const pay = (p: string) => `<i class="pay">${p}</i>`;
const JOBS = [['Medical Assistant', 'Denver, CO'], ['Warehouse Associate', 'Dallas, TX'], ['Customer Support', 'Remote'], ['Electrician', 'Tampa, FL']] as const;

const PICTURES: Record<string, { lang?: string; h: string; p: string; art: string }> = {
  share: { h: 'Find a job.<br>Free, no account.', p: 'Straight from the companies hiring.', art: row(...JOBS[0], pay('$22/hr')) + row(...JOBS[1], pay('$19/hr'), 'on') + row(...JOBS[2], pay('$48k')) + row(...JOBS[3], pay('$31/hr')) },
  'share-job': { h: 'See this job.<br>Apply direct.', p: 'Free, on the company’s own site.', art: `<div class="card"><b class="big"></b><s style="width:55%"></s><div class="facts"><span>Pay</span><span>Place</span><span>Schedule</span></div><s></s><s style="width:88%"></s><s style="width:70%"></s><em class="cta">Apply on company site</em></div>` },
  'share-resume': { h: 'Your best<br>matches first.', p: 'Your resume stays in your browser.', art: row(...JOBS[0], score(92), 'on') + row('Patient Care Tech', 'Aurora, CO', score(84)) + row('Front Desk, Clinic', 'Denver, CO', score(78)) + row('Lab Assistant', 'Boulder, CO', score(71)) },
  'share-extension': { h: 'Job forms,<br>filled for you.', p: 'You check it. You press Submit.', art: `<div class="card">${[['First name', 'Maria'], ['Email', 'maria@example.com'], ['Resume', 'Made for this job']].map(([l, v]) => `<label>${l}<span>${v}<u>✓</u></span></label>`).join('')}<em class="cta">Ready for your review</em></div>` },
  'share-es': { lang: 'es', h: 'Busca trabajo.<br>Gratis, sin cuenta.', p: 'Directo de las empresas.', art: row('Limpieza', 'Houston, TX', pay('$17/h')) + row('Almacén', 'Dallas, TX', pay('$19/h'), 'on') + row('Cocina', 'Phoenix, AZ', pay('$18/h')) + row('Chofer', 'Miami, FL', pay('$24/h')) },
};
const CSS = `*{box-sizing:border-box;margin:0}body{width:1200px;height:630px;background:#f7f7f8;color:#111827;font-family:Inter,sans-serif;display:grid;grid-template-columns:640px 1fr;overflow:hidden}
.l{padding:64px 0 64px 72px;display:flex;flex-direction:column}.brand{display:flex;align-items:center;gap:18px;font-size:36px;font-weight:700;letter-spacing:-.02em}
.brand svg{width:60px;height:60px}h1{font-size:62px;line-height:1.08;letter-spacing:-.035em;margin:auto 0 22px;font-weight:800;white-space:nowrap}p{font-size:29px;color:#4b5563;margin-bottom:auto}
.r{background:#2563eb;display:flex;flex-direction:column;justify-content:center;gap:18px;padding:0 48px 0 44px}
.row{background:#fff;border-radius:18px;padding:20px 24px;display:flex;align-items:center;justify-content:space-between;gap:16px}
.row b{display:block;font-size:26px;letter-spacing:-.01em;white-space:nowrap}.row small{font-size:20px;color:#4b5563}.on{box-shadow:0 0 0 6px #93c5fd}
i{font-style:normal;font-weight:700;font-size:23px;white-space:nowrap}.score{color:#047857;background:#e7f8f0;padding:8px 14px;border-radius:99px}.pay{color:#1d4ed8}
.card{background:#fff;border-radius:22px;padding:34px;display:grid;gap:20px}.card s{display:block;height:16px;border-radius:8px;background:#e5e7eb}.big{display:block;height:34px;width:80%;border-radius:10px;background:#111827}
.facts{display:flex;gap:10px}.facts span{font-size:20px;font-weight:600;color:#1d4ed8;background:#eff6ff;border-radius:99px;padding:8px 16px}
.cta{font-style:normal;font-weight:700;font-size:24px;background:#111827;color:#fff;border-radius:14px;padding:18px;text-align:center}
label{font-size:19px;color:#4b5563;font-weight:600;display:grid;gap:8px}label span{display:flex;justify-content:space-between;font-size:23px;color:#111827;font-weight:500;border:2px solid #a7d9c4;background:#f3fbf7;border-radius:12px;padding:13px 16px}u{text-decoration:none;color:#047857;font-weight:800}`;

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
for (const [name, { lang, h, p, art }] of Object.entries(PICTURES)) {
  await page.setContent(`<!doctype html><html lang="${lang ?? 'en'}"><meta charset="utf-8"><style>${CSS}</style><div class="l"><div class="brand"><svg viewBox="0 0 88 88"><rect width="88" height="88" rx="20" fill="#2563eb"/><path d="M44 26 63 60H25Z" fill="#fff" stroke="#fff" stroke-width="4" stroke-linejoin="round"/></svg>applypilot</div><h1>${h}</h1><p>${p}</p></div><div class="r">${art}</div>`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: join(out, `${name}.png`) });
}
// The store's own screenshot, as a picture a fifth of the size.
const shot = readFileSync(join(import.meta.dirname, '../../extension/docs/store/0-scan.png')).toString('base64');
const webp = await page.evaluate(async (b64) => {
  const img = new Image();
  img.src = `data:image/png;base64,${b64}`;
  await img.decode();
  const c = document.createElement('canvas');
  [c.width, c.height] = [img.width, img.height];
  c.getContext('2d')!.drawImage(img, 0, 0);
  return c.toDataURL('image/webp', 0.86).split(',')[1]!;
}, shot);
await import('node:fs/promises').then((fs) => fs.writeFile(join(out, 'extension-scan.webp'), Buffer.from(webp, 'base64')));
await browser.close();
