import type { ScannedField } from '@applypilot/core/apply/form-scan.ts';
import { deepAll } from '@applypilot/core/apply/form-scan.ts';

/** "Fill as soon as a form opens", on the sites the person turned it on for. */
export type AutoMsg = { type: 'ap-opened'; url: string } | { type: 'ap-auto'; on: boolean };
/** What the background knows of a form that just opened. */
export interface Opened {
  /** The site by the name it is turned on by, when it can be. */
  site: string | null;
  auto: boolean;
  /** They typed answers here before, and the page closed. */
  place: boolean;
  /** Saved jobs still to come in the list they are going through. */
  next?: number;
  /** “Next job” on the last form sent this tab here: fill it as it comes on screen. */
  arrived?: boolean;
}
type Send = (msg: AutoMsg) => Promise<unknown>;

/**
 * Runs `go` once the form is on the screen. A Greenhouse form sits under the job's text: reading the posting, or
 * opening it in a tab behind this one, fills nothing (many sites upload a resume the moment it is attached).
 */
export function whenSeen(fields: ScannedField[], go: () => void): void {
  const boxes = fields.flatMap((f) => deepAll(`[data-aab-id="${f.id}"]`)).filter((e) => e.getClientRects().length);
  if (!boxes.length) return go();
  const seen = new IntersectionObserver((entries) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    seen.disconnect();
    go();
  });
  for (const b of boxes) seen.observe(b);
}

/** The switch at the end of the panel. */
export function autoPart(opened: Opened, send: Send): HTMLElement {
  const label = document.createElement('label');
  label.className = 'auto';
  const box = document.createElement('input');
  box.type = 'checkbox';
  box.checked = opened.auto;
  const note = document.createElement('p');
  const say = () => (note.textContent = box.checked ? 'On. Many sites upload your resume as soon as it is attached. You still submit yourself.' : '');
  say();
  box.onchange = async () => {
    const ok = await send({ type: 'ap-auto', on: box.checked }).then((r) => (r as { ok?: boolean } | undefined)?.ok, () => false);
    if (!ok) box.checked = !box.checked;
    opened.auto = box.checked;
    say();
    if (!ok) note.textContent = 'Couldn’t save. Reload this page and try again.';
  };
  label.append(box, ` Fill ${opened.site} forms as soon as I open one`);
  const wrap = document.createElement('div');
  wrap.append(label, note);
  return wrap;
}
