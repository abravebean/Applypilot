import { afterAll, beforeAll, expect, it } from 'vitest';
import { chromium, type Browser } from 'playwright';
import { formLayout, withoutDetails } from '../src/form-layout.ts';

let browser: Browser;
beforeAll(async () => { browser = await chromium.launch(process.env['CHROME_PATH'] ? { executablePath: process.env['CHROME_PATH'] } : {}); });
afterAll(async () => browser?.close());

it('copies how a form is built, never what is in it', async () => {
  const page = await browser.newPage();
  await page.setContent(`<header><button>Maria Lopez</button></header><h2>Welcome, Maria</h2><form id="a"><label for="f">First name *</label><input id="f" value="Maria">
<label>State<button aria-haspopup="listbox" type="button">Texas</button></label><select id="s"><option selected>Secret choice</option></select><textarea id="t">My story</textarea><button type="submit">Submit</button></form>`);
  await page.fill('#f', 'Maria Typed');
  const out = withoutDetails(await page.evaluate(formLayout), ['Maria', 'Lopez']);
  expect(out).toMatch(/<label for="f"> First name \*/);
  expect(out).toMatch(/<input id="f">/);
  expect(out).toMatch(/<button type="submit"> Submit/);
  expect(out).not.toMatch(/Maria|Lopez|Typed|Texas|Secret|story/);
  await page.close();
});
