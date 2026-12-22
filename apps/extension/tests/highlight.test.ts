import { chromium, type Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { highlightTerms, readPostingText, scan } from '../src/scan.ts';

const PAGE = `<main><h1>Platform Engineer</h1><p>We are a fintech. You will own uptime and SLAs for real-time payments,
write Python scripting for ops, and keep our BigQuery dataset clean. Node.js experience helps.</p>
<p>${'Collaborate with stakeholders across teams. '.repeat(6)}</p><textarea>python</textarea></main>`;

describe('keyword underlines on the scanned page', () => {
  let browser: Browser;
  beforeAll(async () => {
    browser = await chromium.launch(process.env['CHROME_PATH'] ? { executablePath: process.env['CHROME_PATH'] } : {});
  });
  afterAll(async () => browser?.close());

  it('underlines matched words green and missing words red, only in the posting, and a rescan replaces them', async () => {
    const page = await browser.newPage();
    await page.setContent(PAGE);
    const job = await page.evaluate(`(${readPostingText.toString()})()`);
    const r = scan('Python developer who worked with stakeholders.', String(job), 'Platform Engineer');
    expect(r.matched).toEqual(expect.arrayContaining(['python', 'stakeholders']));
    expect(r.missing).toEqual(expect.arrayContaining(['fintech', 'uptime', 'slas', 'real time', 'bigquery', 'dataset', 'scripting']));
    expect(r.missing).not.toContain('js'); // "Node.js" is not the keyword "js"
    const run = () => page.evaluate(`(${highlightTerms.toString()})(${JSON.stringify(r.matched)}, ${JSON.stringify(r.missing)})`);
    expect(await run()).toBeGreaterThan(8);
    const marks = await page.$$eval('span[data-applypilot-kw]', (els) => els.map((e) => [e.textContent, (e as HTMLElement).style.borderBottomColor]));
    const colorOf = (w: string) => marks.find(([t]) => t === w)?.[1];
    expect(colorOf('Python')).toBe('rgb(22, 163, 74)');
    expect(colorOf('stakeholders')).toBe('rgb(22, 163, 74)');
    expect(colorOf('real-time')).toBe('rgb(220, 38, 38)');
    expect(colorOf('SLAs')).toBe('rgb(220, 38, 38)');
    expect(await page.$eval('textarea', (t) => (t as HTMLTextAreaElement).value)).toBe('python');
    const before = marks.length;
    await run();
    expect(await page.$$eval('span[data-applypilot-kw]', (els) => els.length)).toBe(before);
    expect(await page.$eval('main', (m) => (m as HTMLElement).innerText)).toContain('own uptime and SLAs for real-time payments');
  });
});
