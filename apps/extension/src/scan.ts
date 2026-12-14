export { scan, type ScanResult } from '@applypilot/core/ranking/keyword-scan.ts';

/** Run in the job page when the person presses Analyze: their selection, else the posting's own text block. */
export function readPostingText(): string {
  const sel = String(globalThis.getSelection?.() ?? '').trim();
  if (sel.length > 200) return sel.slice(0, 60_000);
  const selectors = [
    '.jobs-description__content', '.jobs-box__html-content', '#jobDescriptionText', '[class*="jobDescription"]',
    '[data-automation-id="jobPostingDescription"]', '.job__description', '#content .posting-page', '[class*="description"]',
    'main', 'article',
  ];
  for (const s of selectors) {
    const el = document.querySelector<HTMLElement>(s);
    if (el && el.innerText.trim().length > 300) return el.innerText.slice(0, 60_000);
  }
  return document.body.innerText.slice(0, 60_000);
}
