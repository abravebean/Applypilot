/**
 * How the open form is built, as text the person can send us when Fill misses something: its tags, names and
 * questions, never what is typed or chosen in it. It only goes to their clipboard. `formLayout` runs in the page, so
 * it must stay self-contained.
 */
export function formLayout(): string {
  const lines: string[] = [];
  const KEEP = 'form, input, select, textarea, button, label, legend, fieldset, h2, h3, h4, iframe, [role], [data-automation-id], [aria-labelledby], [aria-haspopup]';
  const ATTRS = ['id', 'name', 'type', 'role', 'for', 'placeholder', 'autocomplete', 'aria-labelledby', 'aria-haspopup', 'aria-required', 'aria-controls', 'data-automation-id', 'required', 'class'];
  /** Buttons whose words are the form's own; any other may show an answer or an account name. */
  const PLAIN = /^(add|next|save|continue|apply|submit|yes|no|back|cancel|delete|remove|upload|attach|browse|select|choose)\b/i;
  const words = (e: Element) => (e.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 160);
  const walk = (root: Document | ShadowRoot | Element, depth: number) => {
    for (const e of root.children) {
      if (lines.length >= 1500) return;
      if (e.matches('script, style, svg, applypilot-filler, header, nav, footer, [role="option"]')) continue;
      let d = depth;
      if (e.matches(KEEP)) {
        const attrs = ATTRS.flatMap((a) => (e.hasAttribute(a) ? [`${a}="${e.getAttribute(a)!.slice(0, 80)}"`] : []));
        if (e instanceof HTMLIFrameElement && /^https:/.test(e.src)) attrs.push(`src="${new URL(e.src).origin + new URL(e.src).pathname}"`);
        // A label around a drop-down's button would repeat the choice shown on it.
        const own = e.matches('label, legend, h2, h3, h4') && !e.querySelector('button, select, [role="combobox"]') ? words(e) : e.matches('button') && PLAIN.test(words(e)) ? words(e) : '';
        const hidden = e.getClientRects().length ? '' : ' (hidden)';
        lines.push(`${'  '.repeat(Math.min(d, 20))}<${[e.tagName.toLowerCase(), ...attrs].join(' ')}>${own ? ` ${own}` : ''}${hidden}`);
        d++;
      }
      if (e.shadowRoot) {
        lines.push(`${'  '.repeat(Math.min(d, 20))}#shadow of <${e.tagName.toLowerCase()}>`);
        walk(e.shadowRoot, d + 1);
      }
      walk(e, d);
    }
  };
  walk(document.body, 0);
  return `${location.origin}${location.pathname}\n${lines.join('\n')}`;
}

/** Takes the person's own details out, in case the page shows them ("Welcome, Maria"). */
export function withoutDetails(layout: string, details: Array<string | undefined>): string {
  let out = layout.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[email]');
  for (const d of details) if (d && d.trim().length > 1) out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${d.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'giu'), '[mine]');
  return out;
}
