/** Mission control (/lab/): a full mission replays in the browser, job links resolve from the site's own files, nothing leaves the page. */
import type { Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { EVIL } from './fixture.ts';
import { addResume, launch, listReady, open } from './browser.ts';

let browser: Browser;
beforeAll(async () => {
  browser = await launch();
});
afterAll(() => browser?.close());

const done = (page: import('playwright').Page) => page.waitForSelector('body[data-mission="done"]', { timeout: 20_000 });

describe('mission control', () => {
  it('saved jobs: pick one, or compare them all side by side and run one from the table', async () => {
    const { page, clean } = await open(browser, '/');
    await listReady(page);
    const ids = (await page.locator('.row-link').evaluateAll((as) => as.slice(0, 2).map((a) => new URL((a as HTMLAnchorElement).href).searchParams.get('id')!)));
    await page.evaluate((ids) => {
      const t: Record<string, unknown> = {};
      ids.forEach((id, i) => (t[id] = { state: 'saved', day: `2026-12-0${i + 1}`, job: { id, title: `Saved ${i}`, company: 'Co', location: '' } }));
      t.zz9closed0 = { state: 'saved', day: '2026-11-01', job: { id: 'zz9closed0', title: 'Closed job', company: 'Gone Co', location: '' } };
      localStorage.setItem('ap.tracked.v1', JSON.stringify(t));
    }, ids);
    await page.goto(page.url().replace(/\/[^/]*$/, '/lab/?pace=0&model=0'));
    await page.waitForSelector('body[data-ready="1"]');
    await page.check('input[name="src"][value="saved"]');
    expect(await page.locator('#lab-saved-job option').count()).toBe(3);
    await page.click('#lab-compare');
    await page.waitForSelector('#lab-compare-out table.cmp', { timeout: 30_000 });
    expect(await page.locator('#lab-compare-out tbody tr').count()).toBe(3);
    expect(await page.locator('#lab-compare-out').textContent()).toContain('No longer listed');
    await page.locator('#lab-compare-out button[data-run]').first().click();
    await done(page);
    expect(await page.locator('#lab-rail .agent.done').count()).toBe(12);
    await clean();
  }, 60_000);

  it('puts risk and odds first in words with what to change, and highlights what you pick', async () => {
    const { page, clean } = await open(browser, '/lab/?pace=0&model=0');
    await page.waitForSelector('body[data-ready="1"]');
    await page.click('#lab-go');
    await done(page);
    // What the person takes away comes first (resume, letter, form), then risk and odds, then the skill metrics.
    const order = await page.locator('#lab-panels > section').evaluateAll((els) => els.map((e) => e.id));
    expect(order.slice(0, 5)).toEqual(['panel-proof', 'panel-writer', 'panel-pilot', 'panel-odds', 'panel-skills']);
    const odds = page.locator('#panel-odds');
    if (await odds.locator('.odds-say').count()) {
      expect(await odds.locator('.odds-say').textContent()).toMatch(/typical application to get an interview/);
      expect(await odds.locator('.odds-gauge').count()).toBe(1);
      expect(await odds.locator('.odds-h').textContent()).toBe('What would raise it');
    }
    // A finished bot is a button: it jumps to its own panel and both stay highlighted.
    await page.locator('#lab-rail .agent.done[data-agent="skills"]').click();
    expect(await page.locator('#panel-skills').getAttribute('class')).toContain('picked');
    expect(await page.locator('#lab-rail .agent.sel').getAttribute('data-agent')).toBe('skills');
    await page.locator('#lab-jump a[data-to="panel-evidence"]').click();
    expect(await page.locator('#lab-jump a.on').textContent()).toBe('Evidence');
    // A heatmap square says what it compares and stays outlined.
    const cell = page.locator('#panel-evidence td.hcell').first();
    if (await cell.count()) {
      await cell.click();
      expect(await page.locator('#panel-evidence td.hcell.sel').count()).toBe(1);
      expect(await page.locator('#panel-evidence .heat-pick').textContent()).toMatch(/^Selected: .* Similarity \d\.\d\d/);
    }
    await clean();
  });

  it('runs all twelve agents on a sample job and shows the report, with Submit blocked', async () => {
    const { page, clean } = await open(browser, '/lab/?pace=0&model=0');
    await page.waitForSelector('body[data-ready="1"]');
    expect(await page.locator('#lab-person option').count()).toBe(3);
    // No resume yet: a dare to add one sits under the candidate list.
    expect(await page.locator('#lab-dare a').getAttribute('href')).toMatch(/resume\/$/);
    expect(await page.locator('#lab-dare').isVisible()).toBe(true);
    // The top-bar button keeps its plain name for screen readers (the katakana and the tip are decoration).
    expect(await page.getByRole('link', { name: 'Job fit report', exact: true }).first().isVisible()).toBe(true);
    await page.click('#lab-go');
    await done(page);
    expect(await page.locator('#lab-rail .agent.done').count()).toBe(12);
    expect(await page.locator('#lab-log li').count()).toBeGreaterThan(30);
    for (const p of ['skills', 'odds', 'evidence', 'optimizer', 'proof', 'writer', 'pilot']) expect(await page.locator(`.p-${p}`).count()).toBe(1);
    // Too technical for most people: the strategy swarm and critic panels are gone.
    for (const p of ['swarm', 'critic']) expect(await page.locator(`.p-${p}`).count()).toBe(0);
    expect(await page.locator('.p-proof .pill').textContent()).toBe('✓ all your own words');
    // Each result reads at a glance: a heading and one line; the details fold away.
    expect(await page.locator('.p-pilot .glance').textContent()).toMatch(/^\d+ filled for you · \d+ for you to answer$/);
    expect(await page.locator('.p-evidence details.tech').getAttribute('open')).toBeNull();
    expect(await page.locator('.arena-say').textContent()).toContain('review your resume against this job');
    expect(await page.locator('.wall button').isDisabled()).toBe(true);
    expect(await page.locator('.p-pilot .ask').count()).toBeGreaterThanOrEqual(2);
    // Three plain numbers: match score, keywords on the resume, interview chances.
    expect(await page.locator('#lab-report .kv').count()).toBe(3);
    expect(await page.locator('#lab-report .kl').allTextContents()).toEqual(['match score', 'job keywords on your resume', expect.stringMatching(/^interview chances/)]);
    // Without the model, evidence isn't claimed, so the call is "Almost there", in plain words; the reasons fold under "Why?".
    expect(await page.locator('#lab-report .vc').textContent()).toBe('Almost there');
    expect(await page.locator('#lab-report .verdict').textContent()).toContain('Fix the few things below, then apply');
    expect(await page.locator('#lab-report details.why li').count()).toBeGreaterThan(1);
    expect(await page.locator('.p-optimizer .pill').textContent()).toBe('exact optimum');
    expect(await page.locator('.p-evidence .hcell.pick').count()).toBeGreaterThan(3);
    expect(await page.locator('.pareto .star').count()).toBe(1);
    // The arena: twelve bots fire at the boss; once the mission is done he's down and his visor turns blue.
    expect(await page.locator('#lab-arena.won').count()).toBe(1);
    expect(await page.locator('#lab-radar .beam').count()).toBe(12);
    expect(await page.locator('#lab-radar .boss-hp').getAttribute('aria-label')).toBe('Boss health 0%');
    expect(await page.locator('#lab-rail .agent .ar').first().textContent()).toBe('Posting reader');
    // What's missing comes first: keywords and requirements, each one click to copy, then risk, odds and the posting date.
    const gc = page.locator('#lab-report .gapcard');
    expect(await gc.locator('h4').allTextContents()).toEqual(expect.arrayContaining([expect.stringContaining('Missing keywords'), 'Risk, odds and date']));
    // An empty "Missing requirements" box isn't shown; the results follow steps 4 and 5.
    expect(await gc.locator('h4', { hasText: 'Missing requirements 0' }).count()).toBe(0);
    expect(await page.locator('#lab-report h3.rs').allTextContents()).toEqual(['4 Add what you really have', '5 Get your new resume']);
    expect(await gc.textContent()).toContain('Posted:');
    const copy = gc.locator('button.copy').first();
    if (await copy.count()) {
      await page.context().grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
      await copy.click();
      await page.waitForFunction(() => document.querySelector('#lab-report button.copy')?.textContent === 'Copied');
    }
    // What the person can act on sits under the verdict, not at the bottom of the page.
    // Metrics, then what's missing, then a button to the resume rewrite, which holds the download (First_Last_Resume.pdf).
    expect(await page.locator('#lab-report .kpis + .gapcard').count()).toBe(1);
    // Recruiter scan: the exact role title and the company name, each found or missing.
    expect(await page.locator('#lab-report .ats li').count()).toBe(2);
    // Choco, the sidekick, says one line about the result; Blade the ninja shows up only on a good one.
    expect(await page.locator('#lab-report .waddles .wd-say').textContent()).toMatch(/^Choco says: [A-Z0-9]/);
    const fit = Number(await page.locator('#lab-report .blade b').first().textContent().catch(() => 'NaN'));
    const good = (await page.locator('#lab-report .vc').textContent()) === 'Good match';
    const blades = await page.locator('#lab-report .blade').count();
    // Blade only calls it a strong match when no keyword is missing; with some missing, fit is under 100 and Blade says what's missing.
    const missingNow = await page.locator('#lab-report button[data-add]').count();
    if (blades) expect(await page.locator('#lab-report .blade .wd-say').textContent()).toMatch(missingNow ? /^Blade says: Fit \d+/ : /^Blade says: Strong match/);
    if (blades && !good) expect(fit).toBeGreaterThanOrEqual(70);
    // Tap a missing keyword: say where you used it (an example line is filled in), add, retry. It's no longer
    // missing, and the rewrite carries it.
    const chip = page.locator('#lab-report button[data-add]').first();
    const skill = (await chip.getAttribute('data-add'))!;
    await chip.click();
    await page.locator('#mc-kw-form').waitFor({ state: 'visible' });
    const where = await page.locator('#mc-kw-where').inputValue();
    if (where === 'skills') expect(await page.locator('#mc-kw-line').isHidden()).toBe(true);
    else expect((await page.locator('#mc-kw-line').inputValue()).toLowerCase()).toContain(skill.toLowerCase());
    const line = where === 'skills' ? '' : await page.locator('#mc-kw-line').inputValue();
    await page.click('#mc-kw-form button[type=submit]');
    expect(await chip.getAttribute('aria-pressed')).toBe('true');
    await page.click('#lab-retry');
    await page.waitForFunction((s) => document.querySelector('#lab-report .added')?.textContent?.includes(s), skill, { timeout: 20_000 });
    await done(page);
    // The retry is a what-if: it says so, and points to the rewrite for when it's all true.
    expect(await page.locator('#lab-report .whatif').textContent()).toMatch(/score would go \d+ → \d+.*If it’s all true/);
    expect(await page.locator(`#lab-report button[data-add="${skill}"]`).count()).toBe(0);
    expect(await page.locator('#lab-report .waddles .wd-say').textContent()).toMatch(/Keywords matched went \d+ → \d+ of \d+/);
    const rewrite = (await page.locator('#panel-proof').textContent()) ?? '';
    expect(rewrite).toContain(line || skill);
    await page.click('#lab-undo');
    await page.waitForFunction(() => !document.querySelector('#lab-report .added') && document.body.dataset.mission === 'done', null, { timeout: 20_000 });
    // "I have all of these" adds every missing keyword and requirement in one go and retries: nothing is left missing.
    const missingReqs = await page.locator('#lab-report button[data-addreq]').count();
    await page.click('#lab-add-all');
    await page.waitForFunction(() => document.querySelector('#lab-report .added') && document.body.dataset.mission === 'done', null, { timeout: 20_000 });
    expect(await page.locator('#lab-report button[data-add]').count()).toBe(0);
    expect(await page.locator('#lab-report .gapcard').textContent()).toContain('Every skill the posting names is on the resume.');
    if (missingReqs) expect(await page.locator('#lab-report button[data-addreq]').count()).toBeLessThan(missingReqs);
    await page.click('#lab-undo');
    await page.waitForFunction(() => !document.querySelector('#lab-report .added') && document.body.dataset.mission === 'done', null, { timeout: 20_000 });
    // A line marked Yes in "Does your resume show it?" is in the rewrite: pressing Rewrite runs again with it first.
    const judged = page.locator('.judge li').first();
    const proofLine = (await judged.count()) ? await judged.getAttribute('data-line') : null;
    if (proofLine) await judged.locator('button[data-judge="yes"]').click();
    await page.click('#lab-report a.rewrite');
    await page.waitForSelector('#panel-proof.flash', { timeout: 30_000 });
    expect(await page.locator('#panel-proof.flash h3').textContent()).toContain('Your new resume');
    if (proofLine) expect(await page.locator('#panel-proof').textContent()).toContain(proofLine);
    expect(await page.locator('#lab-pdf-note').textContent()).toMatch(/Saves as [A-Za-z]+_[A-Za-z]+_Resume\.pdf/);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#lab-pdf')]);
    expect(dl.suggestedFilename()).toMatch(/^[A-Za-z]+_[A-Za-z]+_Resume\.pdf$/);
    // The evidence matrix shows its first five rows; the rest open on request.
    const rows = page.locator('.p-evidence .heat tbody tr');
    const total = await rows.count();
    await page.click('.p-evidence details.tech > summary'); // folded away as technical
    if (total > 5) {
      expect(await page.locator('.p-evidence .heat tbody tr:visible').count()).toBe(5);
      await page.click('.p-evidence .heat-all');
      expect(await page.locator('.p-evidence .heat tbody tr:visible').count()).toBe(total);
    }
    await clean();
  });

  it('runs the on-device model when this build has it, and says so in the evidence panel', async () => {
    const { page, clean } = await open(browser, '/lab/?pace=0&model=1');
    await page.waitForSelector('body[data-ready="1"]');
    const has = await page.evaluate(async () => (await fetch('../models/minilm/vocab.txt')).ok);
    if (!has) {
      // A build without the model offers no switch and runs the lexical matcher.
      expect(await page.locator('#lab-model-box').isHidden()).toBe(true);
      await clean();
      return;
    }
    await page.waitForSelector('#lab-model-box:not([hidden])', { state: 'attached' }); // inside "More options"
    await page.click('#lab-go');
    await page.waitForSelector('body[data-mission="done"]', { timeout: 90_000 });
    expect(await page.locator('.p-evidence h3 .pill').textContent()).toBe('MiniLM on this device');
    expect(await page.locator('.mcard tbody tr').count()).toBeGreaterThanOrEqual(2);
    expect(await page.locator('.mcard tr.used').count()).toBe(1);
    // The model only suggests proof (held out, its "met" calls cite the right line too rarely), so it's still a review,
    // and the suggestions are the person's to confirm.
    expect(await page.locator('#lab-report .vc').textContent()).toBe('Almost there');
    expect(await page.locator('.p-evidence h3 .pill').count()).toBe(1);
    expect(await page.locator('.judge li').count()).toBeGreaterThan(0);
    // Pairings the matcher can't call are the person's: judging one as proof raises the proven count on the page.
    const box = page.locator('.judge');
    {
      const before = await box.locator('.judged strong').textContent();
      await box.locator('button[data-judge="yes"]').first().click();
      expect(await box.locator('button[data-judge="yes"]').first().getAttribute('aria-pressed')).toBe('true');
      expect(await box.locator('.judged strong').textContent()).not.toBe(before);
      expect(await box.locator('.judged').textContent()).toContain('you confirmed');
    }
    await clean();
  }, 120_000);

  it('runs the entailment model when this build has it (opt-in) and says so in the evidence panel', async () => {
    const { page, clean } = await open(browser, '/lab/?pace=0&model=nli');
    await page.waitForSelector('body[data-ready="1"]');
    const has = await page.evaluate(async () => (await fetch('../models/nli/unigram.json')).ok);
    if (!has) {
      expect(await page.locator('#lab-nli-box').isHidden()).toBe(true);
      await clean();
      return;
    }
    expect(await page.locator('#lab-nli').isChecked()).toBe(true);
    await page.click('#lab-go');
    await page.waitForSelector('body[data-mission="done"]', { timeout: 240_000 });
    expect(await page.locator('.p-evidence h3 .pill').textContent()).toBe('DeBERTa NLI on this device');
    expect(await page.locator('#lab-status').textContent()).not.toContain('couldn’t start');
    expect(await page.locator('.mcard').textContent()).toContain('pinned revision');
    await clean();
  }, 300_000);

  it('keeps the page script small: the engine loads on its own after the page paints', async () => {
    const { page, clean } = await open(browser, '/lab/');
    const res = await page.request.get(page.url().replace(/\/lab\/.*$/, '/assets/lab.js'));
    expect((await res.body()).length).toBeLessThan(76_000); // budget raised 60k→62k for click-to-add keywords, 63k for add-all and requirements, 70k for odds in words + what to change and click-to-highlight; the engine still loads separately, 76k for the where-did-you-use-it picker and keeping Proof lines in the rewrite
    await clean();
  });

  it('on a phone, the step bar never covers the site menu, and the score stays on one line', async () => {
    const { page, clean } = await open(browser, '/lab/?pace=0&model=0&autorun=1', 'phone');
    await done(page);
    // Just past where the bar sits, where it would stick.
    await page.evaluate(() => scrollTo({ top: document.querySelector('#lab-progress')!.getBoundingClientRect().top + scrollY + 60, behavior: 'instant' }));
    const onTop = await page.locator('header.top').evaluate((h) => h.contains(document.elementFromPoint(120, h.getBoundingClientRect().bottom - 20)));
    expect(onTop, 'the menu is what you can tap there').toBe(true);
    const lines = await page.locator('.kpis .kv').first().evaluate((e) => { const r = document.createRange(); r.selectNodeContents(e); return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size; });
    expect(lines).toBe(1);
    await clean();
  });

  it('fits a phone screen after a full mission', async () => {
    const { page, clean } = await open(browser, '/lab/?pace=0&model=0&autorun=1', 'phone');
    await done(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await clean();
  });

  it('downloads a one-page tailored resume and the trace, both made in the browser', async () => {
    const { page, clean } = await open(browser, '/lab/?pace=0&model=0&autorun=1');
    await done(page);
    const [pdf] = await Promise.all([page.waitForEvent('download'), page.click('#lab-pdf')]);
    expect(pdf.suggestedFilename()).toMatch(/\.pdf$/);
    await page.waitForFunction(() => /1 page/.test(document.querySelector('#lab-pdf-note')?.textContent ?? ''));
    const [trace] = await Promise.all([page.waitForEvent('download'), page.click('#lab-trace')]);
    expect(trace.suggestedFilename()).toBe('mission-trace.json');
    await clean();
  });

  it('opens a job from this site by link, and from a job page button', async () => {
    const { page, clean } = await open(browser, '/?q=nurse');
    await page.waitForSelector('body[data-ready="1"]');
    await page.locator('.row-link').first().click();
    await page.waitForSelector('#to-lab');
    const title = (await page.locator('h1').textContent())!.trim();
    await page.click('#to-lab');
    await done(page);
    expect(await page.locator('#lab-target').textContent()).toContain(title);
    await clean();
  });

  it('gives the same match score as the page of the job, also after the skills were edited', async () => {
    const { page, clean } = await open(browser, '/resume/');
    await addResume(page);
    await listReady(page);
    await page.evaluate(() => {
      const p = JSON.parse(localStorage.getItem('ap.profile.v1')!);
      localStorage.setItem('ap.profile.v1', JSON.stringify({ ...p, skills: [...p.skills.slice(1), 'typescript'] }));
    });
    const jobs = await page.locator('.row-link').evaluateAll((as) => [0, 7, 14].map((i) => (as[i] as HTMLAnchorElement).href));
    for (const href of jobs) {
      await page.goto(href);
      const onPage = (await page.locator('text=/^\\d+% match$/').first().textContent())!.replace(/\D/g, '');
      await page.goto(`${(await page.locator('#to-lab').getAttribute('href'))!.replace(/^/, new URL(href).origin)}&pace=0&model=0`);
      if (!(await page.locator('body[data-mission="done"]').count())) await page.waitForSelector('body[data-mission="done"]', { timeout: 20_000 });
      const report = Number((await page.locator('#lab-report .kv').first().textContent())!.split('/')[0]);
      expect(report).toBe(Math.min(99, Number(onPage)));
    }
    await clean();
  }, 60_000);

  it('explains links it cannot use, and never fetches from the employer', async () => {
    const { page, clean, requests } = await open(browser, '/lab/?pace=0&model=0');
    await page.check('input[name="src"][value="url"]');
    await page.fill('#lab-url', 'https://www.linkedin.com/jobs/view/123');
    await page.click('#lab-go');
    await page.waitForFunction(() => /Greenhouse, Lever or Ashby/.test(document.querySelector('#lab-status')?.textContent ?? ''));
    await page.fill('#lab-url', 'https://boards.greenhouse.io/nobody/jobs/999999999');
    await page.click('#lab-go');
    await page.waitForFunction(() => /isn’t in today’s index/.test(document.querySelector('#lab-status')?.textContent ?? ''));
    expect(requests.some((u) => /greenhouse|linkedin/.test(new URL(u).hostname))).toBe(false);
    expect(await page.getAttribute('#lab-url', 'aria-invalid')).toBe('true');
    await page.click('#lab-status button');
    expect(await page.locator('#lab-text').isVisible()).toBe(true);
    await clean();
  });

  it('“Surprise me” opens a listed job and runs on it', async () => {
    const { page, clean } = await open(browser, '/lab/?pace=0&model=0');
    await page.waitForSelector('body[data-ready="1"]');
    await page.check('input[name="src"][value="live"]');
    await page.click('#lab-go');
    await done(page);
    expect(await page.locator('#lab-rail .agent.done').count()).toBe(12);
    await clean();
  }, 60_000);

  it('runs on pasted hostile text without running any of it', async () => {
    const { page, clean } = await open(browser, '/lab/?pace=0&model=0');
    await page.check('input[name="src"][value="paste"]');
    await page.fill('#lab-title', `Engineer ${EVIL}`);
    await page.fill('#lab-company', `Acme ${EVIL}`);
    await page.fill('#lab-text', `Requirements:\n- TypeScript and React ${EVIL}\n- 3+ years with AWS\nNice to have: Docker`);
    await page.click('#lab-go');
    await done(page);
    expect(await page.locator('#lab-target').textContent()).toContain('<script>');
    // No location given: the location wall is left unchecked and said so, not tripped on an empty string.
    expect(await page.locator('#lab-report').textContent()).not.toContain("Can't confirm \"\"");
    expect(await page.locator('#lab-report').textContent()).toContain('no location given');
    await clean();
  });
});
