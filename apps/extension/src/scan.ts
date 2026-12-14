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

/**
 * Run in the job page after a scan: underlines each keyword in the posting, green when the resume has it and
 * red when it doesn't. Only the page the person scanned; a new scan clears the last one's marks first.
 * Self-contained, since Chrome runs it in the page.
 */
export function highlightTerms(matched: string[], missing: string[]): number {
  const MARK = 'data-applypilot-kw';
  for (const m of Array.from(document.querySelectorAll(`span[${MARK}]`))) m.replaceWith(document.createTextNode(m.textContent ?? ''));
  document.body.normalize();
  const color = new Map<string, string>();
  for (const t of missing) color.set(t.toLowerCase(), '#dc2626');
  for (const t of matched) color.set(t.toLowerCase(), '#16a34a');
  const terms = [...color.keys()].sort((a, b) => b.length - a.length);
  if (!terms.length) return 0;
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(?<![A-Za-z0-9.])(${terms.map((t) => t.split(' ').map(esc).join('[\\s-]+')).join('|')})(?:e?s)?(?![A-Za-z0-9+#])`, 'gi');
  const keyOf = (s: string) => s.toLowerCase().replace(/[\s-]+/g, ' ').replace(/(?:e?s)$/, '');
  const find = (s: string) => color.get(s.toLowerCase().replace(/[\s-]+/g, ' ')) ?? color.get(keyOf(s));
  const selectors = [
    '.jobs-description__content', '.jobs-box__html-content', '#jobDescriptionText', '[class*="jobDescription"]',
    '[data-automation-id="jobPostingDescription"]', '.job__description', '#content .posting-page', '[class*="description"]',
    'main', 'article',
  ];
  const root = selectors.map((s) => document.querySelector<HTMLElement>(s)).find((el) => el && el.innerText.trim().length > 300) ?? document.body;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.parentElement?.closest('script,style,noscript,textarea,input,select,[contenteditable="true"]') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  let count = 0;
  for (const node of nodes) {
    const text = node.data;
    re.lastIndex = 0;
    if (!re.test(text)) continue;
    re.lastIndex = 0;
    const frag = document.createDocumentFragment();
    let at = 0;
    for (const m of text.matchAll(re)) {
      const c = find(m[1]!) ?? find(m[0]);
      if (!c) continue;
      frag.append(text.slice(at, m.index));
      const span = document.createElement('span');
      span.setAttribute(MARK, '');
      span.style.cssText = `border-bottom:2px solid ${c};background:${c}14;border-radius:2px`;
      span.textContent = m[0];
      frag.append(span);
      at = m.index! + m[0].length;
      count++;
    }
    if (!at) continue;
    frag.append(text.slice(at));
    node.replaceWith(frag);
  }
  return count;
}
