import type { FormField } from './questions.ts';
import { inState, STATE_NAMES } from '../config/states.ts';

/**
 * Reading an application form, shared by the runner (Playwright sends `scanForm` into the page) and the
 * extension's form filler (runs it in the page directly). One reader means both see the same questions.
 */

/** A form question as found on the page. Its inputs carry `data-aab-id="<id>"` so a filler can find them. */
export interface ScannedField extends FormField {
  id: string;
}

/**
 * Lists the visible questions of the form in `document`, in page order, and tags their inputs.
 * It must stay self-contained (no imports or outside names): the runner sends its source text into the page.
 * Type-to-search drop-downs come back with no options; the caller opens them to read their options.
 */
export function scanForm(): ScannedField[] {
  const visible = (el: Element) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0;
  };
  const textOf = (node: Element | null): string => {
    if (!node) return '';
    const clone = node.cloneNode(true) as Element;
    clone.querySelectorAll('input, select, textarea, button, script, style').forEach((n) => n.remove());
    // Teamtailor ends a label with the word "Required" in a tag of its own: that's the star, not the question.
    for (const e of clone.querySelectorAll('*')) if (!e.children.length && REQUIRED_WORD.test(e.textContent ?? '')) e.textContent = ' *';
    return clone.textContent ?? '';
  };
  const REQUIRED_WORD = /^\s*(required|\(required\))\s*$/i;
  /** The words a person sees in `box`: no hidden error messages or hidden stars, and not the choices' own labels. */
  const seenText = (box: Element): string => {
    const words: string[] = [];
    const walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const parent = walk.currentNode.parentElement!;
      const text = walk.currentNode.textContent ?? '';
      if (!text.trim() || !parent.getClientRects().length || parent.closest('select, textarea, button, script, style')) continue;
      if (parent.closest('label')?.control) continue;
      words.push(REQUIRED_WORD.test(text) ? '*' : text);
    }
    return words.join(' ');
  };
  /** The words beside a box that has no label of its own (BambooHR's files, Breezy): the nearest around it and no other question. */
  const besideIt = (el: HTMLElement): string => {
    const others = (b: Element) =>
      [...b.querySelectorAll<HTMLInputElement>('input, select, textarea')].some((i) => i !== el && i.type !== 'hidden' && (visible(i) || ['file', 'radio', 'checkbox'].includes(i.type)));
    for (let box = el.parentElement; box && !box.matches('form, body') && !others(box); box = box.parentElement) {
      const text = seenText(box).replace(FILE_BUTTON, ' ');
      if (!/[\p{L}\p{N}]/u.test(text)) continue;
      // A box that reads a resume to fill in the form for you is not the form's resume question.
      return text.length > 600 || (el.matches('input[type="file"]') && /auto-?\s?fill|\bparse|\bimport\b/i.test(text)) ? '' : text;
    }
    return '';
  };
  /** What a file box says about itself on every form, whatever it is for. */
  const FILE_BUTTON = /\b(choose|upload|attach|browse|select)( an?| your)? files?\b\s*\*?|\bno files? (selected|chosen)\b|\bfile[- ]?(input|upload)\b/gi;
  /** A box's grey hint that shows how to answer, not what is asked. */
  const HINT_ONLY = /^\W*((mm|dd|yyyy)\W.*|(type|enter|write)( your (answer|response))?( here)?|your (answer|response)|select.*|choose.*)?\W*$/i;
  const clean = (t: string) => t.replace(/[*✱]/g, ' ').replace(/\s+/g, ' ').trim();
  const starred = (t: string) => /[*✱]/.test(t);
  // Greenhouse labels every file box "Attach"; the group around it says what to attach.
  const uploadGroup = (el: Element) => {
    const group = el.matches('input[type="file"]') ? el.closest('[role="group"][aria-labelledby]') : null;
    return group && group.querySelectorAll('input[type="file"]').length === 1 ? group : null;
  };
  const byIds = (ids: string) => ids.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? '').join(' ');
  const labelFor = (el: HTMLElement): string => {
    const upload = byIds(uploadGroup(el)?.getAttribute('aria-labelledby') ?? '');
    if (upload.trim()) return upload;
    const labels = (el as HTMLInputElement).labels;
    // Lever's label also wraps helper text ("No location found…"); its question is in .application-label.
    const named = labels && labels.length ? textOf(labels[0]!.querySelector('.application-label') ?? labels[0]!) : byIds(el.getAttribute('aria-labelledby') ?? '');
    if (clean(named)) return named;
    const aria = el.getAttribute('aria-label') ?? '';
    if (clean(aria.replace(FILE_BUTTON, ' '))) return aria;
    const hint = el.getAttribute('placeholder') ?? '';
    const beside = besideIt(el);
    return HINT_ONLY.test(hint) ? beside || hint || el.getAttribute('name') || '' : hint + (starred(beside) ? ' *' : '');
  };

  // The question for a set of inputs with no fieldset/legend (e.g. Ashby): the nearest ancestor holding all
  // of them, minus the options' own labels.
  // A [role="group"] wrapper names a checkbox group, but for radios it is often a whole section
  // ("Voluntary Self-Identification") holding several questions, so radios use fieldset/radiogroup only.
  const questionFor = (el: Element, inputs: Element[], allowRoleGroup = false): string => {
    const group = el.closest(allowRoleGroup ? 'fieldset, [role="radiogroup"], [role="group"]' : 'fieldset, [role="radiogroup"]');
    let questionText = (group?.querySelector('legend') && textOf(group.querySelector('legend'))) ?? group?.getAttribute('aria-label') ?? '';
    if (!questionText.trim()) {
      let box: Element | null = el.parentElement;
      while (box && !inputs.every((r) => box!.contains(r))) box = box.parentElement;
      // Lever puts the question beside the list of answers: look further out, up to the next question.
      const others = (b: Element) => [...b.querySelectorAll<HTMLInputElement>('input, select, textarea')].some((i) => i.type !== 'hidden' && !inputs.includes(i));
      for (; box && !questionText.trim() && !others(box); box = box.parentElement) {
        const clone = box.cloneNode(true) as Element;
        clone.querySelectorAll('input, script, style').forEach((n) => n.remove());
        // Only the options' labels go: Ashby writes the question itself in a <label> too.
        const own = [...box.querySelectorAll('label')];
        [...clone.querySelectorAll('label')].forEach((l, i) => {
          if (own[i]!.control) l.remove();
        });
        questionText = seenText(box) || (clone.textContent ?? '');
      }
    }
    return questionText;
  };

  // Ashby draws the "required" star with CSS, so only a class on the question's title says so.
  const REQUIRED_CLASS = /(^|\s)_?required(_|\s|$)/i;
  const requiredTitle = (el: Element): boolean => {
    // Greenhouse says it on the group around the boxes.
    const group = el.matches('input[type="radio"], input[type="checkbox"]') ? el.closest('fieldset, [role="radiogroup"]') : uploadGroup(el);
    if (group?.getAttribute('aria-required') === 'true') return true;
    const entry = el.closest('[data-field-path]') ?? el.closest('fieldset');
    const titles = entry ? [...entry.querySelectorAll('label')].filter((l) => !l.control) : [];
    return [...((el as HTMLInputElement).labels ?? []), ...titles].some((l) => REQUIRED_CLASS.test(l.className));
  };

  // A Yes and a No button over a hidden checkbox (Ashby). The checkbox alone can't tell "No" from "not answered".
  const yesNoButtons = (box: Element): HTMLButtonElement[] | null => {
    const parent = box.parentElement;
    if (!parent || parent.querySelectorAll('input, select, textarea').length !== 1) return null;
    const buttons = [...parent.querySelectorAll('button')];
    return buttons.length === 2 && /^yes$/i.test(clean(buttons[0]!.textContent ?? '')) && /^no$/i.test(clean(buttons[1]!.textContent ?? '')) && buttons.every(visible) ? buttons : null;
  };
  /** The nearest text around a Yes/No pair that holds no other question. */
  const yesNoQuestion = (el: Element): string => {
    for (let box = el.parentElement; box && box.querySelectorAll('input, select, textarea').length === 1; box = box.parentElement) {
      const text = textOf(box);
      if (clean(text)) return text;
    }
    return '';
  };

  const fields: Array<{ id: string; label: string; type: string; required: boolean; options?: string[]; combobox?: boolean; group?: boolean }> = [];
  const seenGroups = new Set<string>();
  let n = 0;
  for (const el of document.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('input, select, textarea')) {
    const type = el instanceof HTMLSelectElement ? 'select' : el instanceof HTMLTextAreaElement ? 'textarea' : (el.type || 'text').toLowerCase();
    if (['hidden', 'submit', 'button', 'image', 'reset', 'search', 'password'].includes(type)) continue;
    if (type !== 'file' && type !== 'radio' && type !== 'checkbox' && !visible(el)) continue;
    // Invisible helper inputs that only carry a drop-down's "required" flag: no label, nothing to answer.
    if (type !== 'file' && type !== 'radio' && type !== 'checkbox' && getComputedStyle(el).opacity === '0' && (!clean(labelFor(el as HTMLElement)) || el.tabIndex < 0)) continue;

    const buttons = type === 'checkbox' ? yesNoButtons(el) : null;
    if (buttons) {
      const question = yesNoQuestion(el);
      const rawLabel = question || labelFor(el);
      const id = `aab${n++}`;
      buttons.forEach((b) => (b.dataset['aabId'] = id));
      fields.push({
        id,
        label: clean(rawLabel),
        type: 'radio',
        required: el.required || el.getAttribute('aria-required') === 'true' || starred(rawLabel) || requiredTitle(el),
        options: buttons.map((b) => clean(b.textContent ?? '')),
      });
      continue;
    }

    // "Select all that apply" is one question, not one per box: checkboxes sharing a name (question_1[] on
    // Greenhouse, cards[…][field0] on Lever), or the boxes of an Ashby group, each named after its own option.
    const ashbyGroup = type === 'checkbox' ? el.closest('[data-field-path] fieldset') : null;
    const inGroup = (b: Element) => b.closest('fieldset, [role="group"]');
    if (type === 'checkbox' && (ashbyGroup || /\]$/.test(el.getAttribute('name') ?? '') || (el.getAttribute('name') && inGroup(el)))) {
      const name = ashbyGroup?.closest('[data-field-path]')?.getAttribute('data-field-path') || el.getAttribute('name')!;
      const boxes = [...(ashbyGroup ?? document).querySelectorAll<HTMLInputElement>(ashbyGroup ? 'input[type="checkbox"]' : `input[type="checkbox"][name="${CSS.escape(name)}"]`)];
      // Without the brackets (Recruitee), boxes are one question only when a fieldset of their own says so.
      const together = ashbyGroup || /\]$/.test(name) || (boxes.every((b) => inGroup(b) === inGroup(el)) && inGroup(el)!.querySelectorAll('input, select, textarea').length === boxes.length);
      if (together && boxes.length > 1) {
        if (seenGroups.has(name)) continue;
        seenGroups.add(name);
        const question = questionFor(el, boxes, true);
        const rawLabel = question.trim() ? question : name;
        const id = `aab${n++}`;
        boxes.forEach((b) => (b.dataset['aabId'] = id));
        fields.push({
          id,
          label: clean(rawLabel),
          type: 'checkbox',
          group: true,
          required: boxes.some((b) => b.required) || starred(rawLabel) || requiredTitle(el),
          options: boxes.map((b) => clean(textOf(b.labels?.[0] ?? null)) || b.value),
        });
        continue;
      }
    }

    if (type === 'radio') {
      const name = el.getAttribute('name') ?? `radio${n}`;
      if (seenGroups.has(name)) continue;
      seenGroups.add(name);
      const radios = [...document.querySelectorAll<HTMLInputElement>(`input[type="radio"][name="${CSS.escape(name)}"]`)];
      const questionText = questionFor(el, radios);
      const rawLabel = questionText.trim() ? questionText : name;
      const id = `aab${n++}`;
      radios.forEach((r) => (r.dataset['aabId'] = id));
      fields.push({
        id,
        label: clean(rawLabel),
        type: 'radio',
        required: radios.some((r) => r.required) || starred(rawLabel) || requiredTitle(el),
        options: radios.map((r) => clean(textOf(r.labels?.[0] ?? null)) || r.value),
      });
      continue;
    }

    let rawLabel = labelFor(el);
    // One box under its own question ("Our privacy notice": "I agree"): the box's words alone don't say to what.
    const legend = type === 'checkbox' ? el.closest('fieldset')?.querySelector('legend') : null;
    if (legend && clean(textOf(legend)) && legend.parentElement!.querySelectorAll('input, select, textarea').length === 1) {
      const option = clean(rawLabel);
      if (/^(yes|no)\b/i.test(option)) {
        const id = `aab${n++}`;
        el.dataset['aabId'] = id;
        fields.push({ id, label: clean(textOf(legend)), type: 'checkbox', group: true, required: (el as HTMLInputElement).required || starred(textOf(legend)) || requiredTitle(el), options: [option] });
        continue;
      }
      rawLabel = `${clean(textOf(legend))}: ${rawLabel}${starred(textOf(legend)) ? ' *' : ''}`;
    }
    const id = `aab${n++}`;
    el.dataset['aabId'] = id;
    // Lever's location box is a type-to-search one too, without saying so.
    if ((el.getAttribute('role') === 'combobox' || el.matches('.location-input')) && el instanceof HTMLInputElement) {
      // Options load when it opens; discoverFields' caller reads them.
      fields.push({ id, label: clean(rawLabel), type: 'select', combobox: true, required: el.required || el.getAttribute('aria-required') === 'true' || starred(rawLabel) || requiredTitle(el), options: [] });
      continue;
    }
    fields.push({
      id,
      label: clean(rawLabel),
      type: type === 'text' && /^\s*(mm|dd|yyyy)\s*[/.-]/i.test(el.getAttribute('placeholder') ?? '') ? 'date' : ['text', 'email', 'tel', 'url', 'number', 'date', 'file', 'checkbox', 'select', 'textarea'].includes(type) ? type : 'text',
      required: el.required || el.getAttribute('aria-required') === 'true' || starred(rawLabel) || requiredTitle(el),
      options:
        el instanceof HTMLSelectElement
          ? [...el.options].filter((o) => o.value !== '' && !/^(please )?select|^--|^[–—]|^choose|^no answer$/i.test(o.text.trim())).map((o) => o.text.trim())
          : undefined,
    });
  }
  return fields as ScannedField[];
}

/**
 * Where the page says the job is: Greenhouse, Lever and Ashby each show it beside the title. Empty when it doesn't
 * say. Self-contained: the runner sends it into the page too.
 */
export function postedPlaces(): string[] {
  const found = [...document.querySelectorAll('.job__location, #header .location, .app-title ~ .location, .posting-categories .location, .posting-categories .sort-by-time, .ashby-job-posting-location')];
  for (const h of document.querySelectorAll('.ashby-job-posting-left-pane h2')) {
    if (/^locations?$/i.test((h.textContent ?? '').trim()) && h.nextElementSibling) found.push(h.nextElementSibling);
  }
  return [...new Set(found.map((e) => (e.textContent ?? '').replace(/\s+/g, ' ').replace(/[\s/]+$/, '').trim()))].filter(Boolean);
}

/** The choices of an open type-to-search drop-down; Lever's places carry a class, not a role. */
export const OPTION_SELECTOR = '[role="option"], .dropdown-results .dropdown-location';
/** Lever showing "Analyzing resume": when it finishes, it writes what it read over the other boxes. */
export const READING_RESUME = '.resume-upload-working';

/**
 * Whether a Yes/No button is the chosen one. Self-contained: the runner sends it into the page too.
 * Older forms mark it only with a class such as "_active_1svni_57".
 */
export function buttonChosen(b: Element): boolean {
  const pressed = b.getAttribute('aria-pressed');
  return pressed !== null ? pressed === 'true' : /(^|[\s_-])(active|selected)/i.test(b.getAttribute('class') ?? '');
}

/**
 * What a type-to-search box shows as chosen: Greenhouse's (react-select) puts it beside the box, Lever's keeps the
 * place in a hidden input. Empty when nothing is chosen; null for a box of another kind, which can't be told.
 * Self-contained: the runner sends it into the page too.
 */
export function comboChoice(input: Element): string | null {
  if (input.matches('.location-input')) return input.parentElement?.querySelector<HTMLInputElement>('input[name="selectedLocation"]')?.value ?? null;
  const control = input.closest('.select__control');
  if (!control) return null;
  return [...control.querySelectorAll('.select__single-value, .select__multi-value')].map((e) => (e.textContent ?? '').trim()).join(', ');
}

const letters = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
/** Whether a box still says what was written. A page may format it ("5550100100" → "(555) 010-0100", "+1 555…"). */
export function sameText(type: string, now: string, written: string): boolean {
  const [a, b] = [letters(now), letters(written)];
  return a === b || (type === 'tel' && a !== '' && (a.endsWith(b) || b.endsWith(a)));
}

/** For a city answer ("Dallas, TX"): an option naming that city in that state ("Dallas, Texas, United States"). */
export function cityOptionMatcher(value: string): (options: string[]) => string | undefined {
  const [city = '', state = ''] = value.split(',').map((p) => p.trim());
  const cityRe = new RegExp(`^${city.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
  return (options) =>
    options.find((o) => cityRe.test(o) && (!state || inState(state, o) || new RegExp(`\\b${STATE_NAMES[state.toUpperCase()] ?? state}\\b`, 'i').test(o)));
}

/**
 * For a typed answer in a search drop-down: the option that is the answer, or the only option that starts with
 * it ("Bachelor's" → "Bachelor's Degree"). Two candidates means it isn't clear which, so nothing is picked.
 */
export function textOptionMatcher(value: string): (options: string[]) => string | undefined {
  const v = value.toLowerCase();
  return (options) => {
    const exact = options.find((o) => o.toLowerCase() === v);
    if (exact) return exact;
    const starts = options.filter((o) => o.toLowerCase().startsWith(v));
    return starts.length === 1 ? starts[0] : undefined;
  };
}

/**
 * Whether the fields on a page are a job application rather than, say, a newsletter box in the footer (the
 * bot once typed the applicant's email into a careers page's marketing sign-up). An application asks for a name or a
 * resume; anything else means the form is still behind an Apply button, or not there at all.
 */
export function looksLikeApplication(fields: Array<Pick<FormField, 'label' | 'type'> & { required?: boolean }>): boolean {
  if (fields.some((f) => f.type === 'file' || /first name|last name|full name|legal name|given name|surname|family name|^name$|your name|resume|résumé|\bcv\b/i.test(f.label))) {
    return true;
  }
  // A step of a multi-step form that asks several required things (a newsletter box asks one).
  return fields.filter((f) => f.required && f.type !== 'checkbox').length >= 2;
}
