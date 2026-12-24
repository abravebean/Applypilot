/** "Tell us about a time when…" and the three lengths, in the apply kit and on My answers. */
import type { Browser, Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { a11y, addResume, base, launch, listReady, open, overflowsX } from './browser.ts';

let browser: Browser;
beforeAll(async () => {
  browser = await launch();
});
afterAll(() => browser?.close());

const fakeClipboard = (page: Page) =>
  page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t: string) => void ((window as unknown as { copied: string }).copied = t) } });
  });
const copied = (page: Page) => page.evaluate(() => (window as unknown as { copied?: string }).copied);
const out = (page: Page) => page.locator('[data-story-out]').textContent();
const copy = (page: Page) => page.locator('[data-story-copy]');

describe('tell us about a time', () => {
  for (const size of ['desktop', 'phone'] as const)
    it(`starts from the resume, waits for the blanks, and keeps the story for the next job (${size})`, async () => {
      const { page, clean } = await open(browser, '', size);
      await fakeClipboard(page);
      await addResume(page);
      await page.goto(`${base()}/?q=icu`);
      await listReady(page);
      await page.locator('.row-link').first().click();
      await page.click('#tailor');
      await page.selectOption('[data-story-topic]', 'customer');
      const did = await page.locator('[data-part=did]').inputValue();
      expect(did).toMatch(/^I /);
      expect(await out(page)).toContain('[how it turned out]');
      expect(await copy(page).isDisabled()).toBe(true);
      await page.fill('[data-part=before]', 'We were two nurses short');
      await page.fill('[data-part=after]', 'Everyone got their medicine on time');
      expect(await page.locator('[data-story-out] mark').count()).toBe(0);
      await copy(page).click();
      await expect.poll(() => copied(page)).toMatch(/^This was .+\. We were two nurses short\. I .+\. Everyone got their medicine on time\.$/);
      await page.click('#kit-story [data-length=short]');
      expect(await page.locator('[data-part=before]').count()).toBe(0);
      expect(await out(page)).toMatch(/^At .+, I .+ on time\.$/);
      await page.click('#kit-story [data-length=long]');
      expect(await page.locator('[data-story-out] mark').allTextContents()).toEqual(['[what made it hard]', '[what you learned]']);
      expect(await a11y(page)).toEqual([]);
      expect(await overflowsX(page)).toBe(false);

      await page.goto(`${base()}/answers/`);
      await page.selectOption('[data-story-topic]', 'customer');
      expect(await page.locator('[data-part=after]').inputValue()).toBe('Everyone got their medicine on time');
      expect(await page.locator('[data-story-topic] option[value=customer]').textContent()).toContain('✓');
      expect(await a11y(page)).toEqual([]);
      expect(await overflowsX(page)).toBe(false);
      await page.goto(`${base()}/resume/`);
      await page.click('#delete');
      await expect.poll(() => page.evaluate(() => localStorage.getItem('ap.stories.v1'))).toBeNull();
      await clean();
    });

  it('without a resume the person tells it themselves, and a look around saves nothing', async () => {
    const { page, clean } = await open(browser, '/answers/');
    await page.selectOption('[data-story-topic]', 'conflict');
    expect(await page.locator('[data-story-line]').count()).toBe(0);
    expect(await page.evaluate(() => localStorage.getItem('ap.stories.v1'))).toBeNull();
    await page.fill('[data-part=did]', 'I asked <b>why</b>');
    expect(await out(page)).toBe('[what was going on] I asked <b>why</b>. [how it turned out]');
    await page.reload();
    await page.selectOption('[data-story-topic]', 'conflict');
    expect(await page.locator('[data-part=did]').inputValue()).toBe('I asked <b>why</b>');
    await clean();
  });

  it('gives "Why do you want to work here?" in lengths, keeping an edit to each', async () => {
    const { page, clean } = await open(browser, '');
    await addResume(page);
    await page.goto(`${base()}/?q=icu`);
    await listReady(page);
    await page.locator('.row-link').first().click();
    await page.click('#tailor');
    const why = page.locator('#why-text');
    const medium = await why.inputValue();
    await page.click('#why-lengths [data-length=short]');
    const short = await why.inputValue();
    expect(medium.startsWith(short) && short.length < medium.length).toBe(true);
    await why.fill('Short and mine.');
    await page.click('#why-lengths [data-length=medium]');
    expect(await why.inputValue()).toBe(medium);
    await page.click('#why-lengths [data-length=short]');
    expect(await why.inputValue()).toBe('Short and mine.');
    await clean();
  });
});
