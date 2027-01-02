import type { FormField } from './questions.ts';
import { inState, STATE_NAMES } from '../config/states.ts';

/**
 * Reading an application form, shared by the runner (Playwright sends `scanForm` into the page) and the
 * extension's form filler (runs it in the page directly). One reader means both see the same questions.
 */

/** A form question as found on the page. Its inputs carry `data-aab-id="<id>"` so a filler can find them. */
export interface ScannedField extends FormField {
  id: string;
  /** A drop-down opened by a button (Workday, BambooHR, Paylocity): it can't be typed in, only opened and picked from. */
  menu?: boolean;
}

/**
 * Lists the visible questions of the form in `document`, in page order, and tags their inputs.
 * It must stay self-contained (no imports or outside names): the runner sends its source text into the page.
 * Type-to-search drop-downs come back with no options; the caller opens them to read their options.
 */
export function scanForm(): ScannedField[] {
  /** Everything matching, in page order, also inside web components (SmartRecruiters builds each box as one). */
  const all = <T extends Element>(selector: string, root: Document | ShadowRoot = document): T[] => {
    const inside = [...root.querySelectorAll('*')].filter((e) => e.shadowRoot);
    if (!inside.length) return [...root.querySelectorAll<T>(selector)];
    return [...root.querySelectorAll<Element>('*')].flatMap((e) => [...(e.matches(selector) ? [e as T] : []), ...(e.shadowRoot ? all<T>(selector, e.shadowRoot) : [])]);
  };
  const MENU = 'button[aria-haspopup="listbox"], [role="combobox"]:not(input, select, textarea)';
  /** Choices drawn as a row of buttons with one pressed (Oracle's "Yes" and "No"). */
  const PILL = 'button.cx-select-pill-section, [role="group"] button[aria-pressed], [role="radiogroup"] button[aria-pressed]';
  const QUESTION = `input, select, textarea, ${MENU}, ${PILL}`;
  const visible = (el: Element) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0;
  };
  /** Nothing of the box's form (or of the tab or section it is in) is drawn. */
  const closedAround = (el: Element) => {
    const around = el.closest('form, [role="tabpanel"]');
    if (!around || getComputedStyle(around).display === 'contents') return false;
    for (let up: Element | null = el.parentElement; up; up = up.parentElement) {
      if (up.getClientRects().length) return false;
      if (up === around) return true;
    }
    return false;
  };
  const textOf = (node: Element | null): string => {
    if (!node) return '';
    const clone = node.cloneNode(true) as Element;
    clone.querySelectorAll('input, select, textarea, button, script, style').forEach((n) => n.remove());
    // Paylocity's label also wraps the list it names, with the current choice in it ("State" + "Select a state").
    clone.querySelectorAll('[aria-haspopup="listbox"]').forEach((n) => n.remove());
    // Teamtailor ends a label with the word "Required" in a tag of its own: that's the star, not the question.
    for (const e of clone.querySelectorAll('*')) if (!e.children.length && REQUIRED_WORD.test(e.textContent ?? '')) e.textContent = ' *';
    return (clone.textContent ?? '').replace(/\(required\)/gi, ' *');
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
      words.push(REQUIRED_WORD.test(text) ? '*' : text.replace(/\(required\)/gi, ' *'));
    }
    return words.join(' ');
  };
  /** The words beside a box that has no label of its own (BambooHR's files, Breezy): the nearest around it and no other question. */
  const besideIt = (el: HTMLElement): string => {
    const others = (b: Element) =>
      [...b.querySelectorAll<HTMLInputElement>(QUESTION)].some((i) => i !== el && i.type !== 'hidden' && (visible(i) || ['file', 'radio', 'checkbox'].includes(i.type)));
    for (let box = el.parentElement; box && !box.matches('form, body') && !others(box); box = box.parentElement) {
      const text = seenText(box).replace(FILE_BUTTON, ' ');
      if (!/[\p{L}\p{N}]/u.test(text)) continue;
      // A box that reads a resume to fill in the form for you is not the form's resume question.
      return text.length > 600 || (el.matches('input[type="file"]') && /auto-?\s?fill|automatically fill|\bparse|\bimport\b/i.test(text)) ? '' : text;
    }
    return '';
  };
  /** What a file box says about itself on every form, whatever it is for. */
  const FILE_BUTTON = /\b(choose|upload|attach|browse|select)( an?| your)? files?\b\s*\*?|\bno files? (selected|chosen)\b|\bfile[- ]?(input|upload)\b|\bclick to upload\b( or)?|\bdrag (and|&) drop\b( (a |your )?files?)?( here)?/gi;
  /** A box's grey hint that shows how to answer, not what is asked. */
  const HINT_ONLY = /^\W*((mm|dd|yyyy)\W.*|(type|enter|write)( your (answer|response))?( here)?|your (answer|response)|select.*|choose.*|start typing.*|type to search.*)?\W*$/i;
  /** The page's complaint under an empty box ("This info is required." on Oracle): it says required, and is no part of the question. */
  const COMPLAINT = /\bthis (?:info|information|field|question|answer) is required\b[.!]?/gi;
  /** The same under a box, naming it: "School Name" + "School name is required" (Paylocity). */
  const SAID_TWICE = /^(.{2,120}?) \1 (?:field )?is (?:a )?required(?: field)?[.!]?$/i;
  const clean = (t: string) => t.replace(COMPLAINT, ' ').replace(/[*✱]/g, ' ').replace(/\s+/g, ' ').trim().replace(SAID_TWICE, '$1');
  /** The label of this box alone. A label around a whole group of choices (Lever's race question) names the question. */
  const ownLabel = (el: HTMLInputElement): HTMLLabelElement | null => {
    const labels = [...(el.labels ?? [])];
    return labels.find((l) => !labels.some((o) => o !== l && l.contains(o))) ?? null;
  };
  /**
   * A box with nothing around it to say what it asks is called by its name in the page's code: "cResume" (Breezy)
   * is "Resume", "resumator-eeoc_disability-value" (JazzHR) is "Disability". A name that is only a number stays.
   */
  const fromName = (name: string): string => {
    const words = name
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .split(/[^A-Za-z]+/)
      .filter((w) => w && !/^(c|resumator|eeoc?|value|field|input|question|section|custom|form|data|answers?)$/i.test(w));
    return words.length ? words.join(' ').replace(/^./, (c) => c.toUpperCase()) : name;
  };
  /** A box people can't see or reach, there to catch robots: far off the page, or named as a trap. */
  const trap = (el: HTMLElement): boolean => {
    if (/^(hp|honey ?pot|bot-?trap)([-_]|$)/i.test(el.getAttribute('name') ?? el.id) || /^hp-/i.test(el.getAttribute('autocomplete') ?? '')) return true;
    const r = el.getBoundingClientRect();
    return r.right + scrollX < -200 || r.bottom + scrollY < -200;
  };
  const starred = (t: string) => /[*✱]/.test(t) || t.search(COMPLAINT) >= 0;
  // Greenhouse labels every file box "Attach"; the group around it says what to attach.
  const uploadGroup = (el: Element) => {
    const group = el.matches('input[type="file"]') ? el.closest('[role="group"][aria-labelledby]') : null;
    return group && group.querySelectorAll('input[type="file"]').length === 1 ? group : null;
  };
  const byIds = (from: Element, ids: string) => ids.split(/\s+/).map((id) => (from.getRootNode() as Document).getElementById?.(id)?.textContent ?? '').join(' ').replace(/\(required\)/gi, ' *');
  /** What the page tells the browser's own autofill a box is for, when nothing beside the box says it. */
  const AUTOCOMPLETE: Record<string, string> = { 'given-name': 'First name', 'family-name': 'Last name', name: 'Full name', email: 'Email', tel: 'Phone', 'address-level2': 'City', 'address-level1': 'State', 'postal-code': 'ZIP' };
  /** A box inside a web component is often named on the component itself. */
  const hostLabel = (el: Element): string => {
    const root = el.getRootNode();
    return root instanceof ShadowRoot ? (root.host.getAttribute('label') ?? root.host.getAttribute('aria-label') ?? '') : '';
  };
  /** A hidden file box named only on the button that opens it ("Select Resume to Upload", Paylocity). */
  const uploadButton = (el: Element): string => {
    if (!el.matches('input[type="file"]')) return '';
    for (let box = el.parentElement; box && !box.matches('form, body') && box.querySelectorAll('input, select, textarea').length === 1; box = box.parentElement) {
      if (/auto-?\s?fill|automatically fill|\bparse|\bimport\b/i.test(box.textContent ?? '')) return '';
      const text = [...box.querySelectorAll('button')].map((b) => b.textContent ?? '').join(' ');
      if (text.trim() && box.parentElement && !/auto-?\s?fill|automatically fill/i.test(el.closest('[role="dialog"]')?.textContent ?? '')) return text.replace(FILE_BUTTON, ' ');
    }
    return '';
  };
  /** The question of a drop-down opened by a button. Its own text is the current choice, so that never counts. */
  const menuLabel = (el: HTMLElement): string => {
    const own = (el as HTMLButtonElement).labels?.[0];
    if (own && clean(textOf(own))) return textOf(own);
    const ids = (el.getAttribute('aria-labelledby') ?? '').split(/\s+/).filter((id) => id && id !== el.id && !el.querySelector(`#${CSS.escape(id)}`));
    const named = byIds(el, ids.join(' '));
    if (clean(named)) return named;
    const others = (b: Element) => [...b.querySelectorAll<HTMLInputElement>(QUESTION)].some((i) => i !== el && !el.contains(i) && i.type !== 'hidden' && visible(i));
    for (let box = el.parentElement; box && !box.matches('form, body') && !others(box); box = box.parentElement) {
      // BambooHR's label belongs to a hidden list beside the button.
      const label = [...box.querySelectorAll('label, legend')].find((l) => clean(textOf(l)));
      if (label) return textOf(label);
      const words = seenText(box);
      // The choice it shows now, without the lines of its closed list (Paylocity keeps them inside).
      const choice = seenText(el).trim() || (el.textContent?.trim() ?? '');
      const beside = choice ? words.replace(choice, ' ') : words;
      if (/[\p{L}\p{N}]/u.test(beside)) return beside.length > 600 ? '' : beside;
    }
    const aria = el.getAttribute('aria-label') ?? '';
    return aria.replace(el.textContent?.trim() || '\0', ' ').replace(/[–-]*\s*select( one)?\s*[–-]*/i, ' ').replace(/\brequired\b/i, ' *') || hostLabel(el);
  };
  const labelFor = (el: HTMLElement): string => {
    const upload = byIds(el, uploadGroup(el)?.getAttribute('aria-labelledby') ?? '');
    if (upload.trim()) return upload;
    const labels = (el as HTMLInputElement).labels;
    // Lever's label also wraps helper text ("No location found…"); its question is in .application-label.
    const named = labels && labels.length ? textOf(labels[0]!.querySelector('.application-label') ?? labels[0]!) : byIds(el, el.getAttribute('aria-labelledby') ?? '');
    // A label that is only the button ("Attach file", Hireology) doesn't say which file.
    if (clean(el.matches('input[type="file"]') ? named.replace(FILE_BUTTON, ' ') : named)) return named;
    const aria = el.getAttribute('aria-label') ?? '';
    if (clean(aria.replace(FILE_BUTTON, ' '))) return aria;
    const hint = el.getAttribute('placeholder') ?? '';
    const beside = besideIt(el) || hostLabel(el) || uploadButton(el);
    return HINT_ONLY.test(hint) ? beside || AUTOCOMPLETE[el.getAttribute('autocomplete') ?? ''] || hint || fromName(el.getAttribute('name') ?? '') : hint + (starred(beside) ? ' *' : '');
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
      // One choice alone, inside its own label (Lever): its words are the choice, not the question.
      const own = inputs.length === 1 ? ownLabel(inputs[0]! as HTMLInputElement) : null;
      if (own?.contains(el)) box = own.parentElement;
      // Lever puts the question beside the list of answers: look further out, up to the next question.
      const others = (b: Element) => [...b.querySelectorAll<HTMLInputElement>(QUESTION)].some((i) => i.type !== 'hidden' && !inputs.includes(i));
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

  /** The buttons that are choices of the same question as this one, in a box that holds nothing else to answer. */
  const pillsWith = (b: Element): HTMLButtonElement[] => {
    const box = b.closest('ul, [role="group"], [role="radiogroup"]');
    if (!box || box.closest('[role="toolbar"], header, nav, footer') || box.querySelector('input:not([type="hidden"]), select, textarea')) return [];
    const list = [...box.querySelectorAll('button')].filter(visible);
    return list.length > 1 && list.every((x) => x.matches(PILL) && clean(x.textContent ?? '')) ? list : [];
  };
  const pillsQuestion = (list: HTMLButtonElement[]): string => {
    const group = list[0]!.closest('ul, [role="group"], [role="radiogroup"]')!;
    const named = byIds(group, group.getAttribute('aria-labelledby') ?? '');
    if (clean(named)) return named;
    if (clean(group.getAttribute('aria-label') ?? '')) return group.getAttribute('aria-label')!;
    const others = (b: Element) => [...b.querySelectorAll<HTMLInputElement>(QUESTION)].some((i) => i.type !== 'hidden' && !list.includes(i as Element as HTMLButtonElement) && visible(i));
    for (let box: Element | null = group.parentElement; box && !box.matches('form, body') && !others(box); box = box.parentElement) {
      const text = seenText(box);
      if (clean(text)) return text.length > 1000 ? '' : text;
    }
    return '';
  };
  /** The page's own mark for "required" on the words of a question whose star is drawn with CSS (Oracle). */
  const requiredWords = (group: Element): boolean => {
    const marked = (e: Element | null | undefined) => !!e && /--required(\s|$)/.test(e.className);
    if (group.getAttribute('aria-required') === 'true') return true;
    const named = (group.getAttribute('aria-labelledby') ?? '').split(/\s+/).filter(Boolean);
    if (named.length) return named.some((id) => marked((group.getRootNode() as Document).getElementById?.(id)));
    // A question not tied to its choices: the words right around them.
    return [...(group.parentElement?.children ?? [])].some((e) => e !== group && !e.querySelector(QUESTION) && marked(e));
  };

  const fields: Array<{ id: string; label: string; type: string; required: boolean; options?: string[]; combobox?: boolean; menu?: boolean; group?: boolean; section?: string; maxLength?: number }> = [];
  /** One answer is sometimes asked for in several small boxes (split-boxes.ts): their heading, and how much fits. */
  const smallBox = (el: HTMLElement, label: string): { section?: string; maxLength?: number } => {
    const most = el instanceof HTMLInputElement && (el.type === 'text' || el.type === 'tel') && el.maxLength > 0 && el.maxLength <= 4 ? el.maxLength : 0;
    if (!most && !/^(month|day|year|mm|dd|yyyy)$/i.test(label)) return {};
    const group = el.closest('fieldset, [role="group"]');
    const section = group ? clean(textOf(group.querySelector('legend')) || byIds(group, group.getAttribute('aria-labelledby') ?? '') || (group.getAttribute('aria-label') ?? '')) : '';
    return { ...(section ? { section } : {}), ...(most ? { maxLength: most } : {}) };
  };
  const seenGroups = new Set<string>();
  let n = 0;
  // Tags of an earlier look: a page that moved to its next step may have kept some of the boxes.
  for (const old of all<HTMLElement>('[data-aab-id]')) delete old.dataset['aabId'];
  const yesNoPairs = new Set<Element>();
  const pressed = new Set<Element>();
  for (const found of all<HTMLElement>(QUESTION)) {
    if (found.matches(PILL)) {
      if (pressed.has(found)) continue;
      const list = pillsWith(found);
      list.forEach((b) => pressed.add(b));
      const rawLabel = list.length ? pillsQuestion(list) : '';
      if (!clean(rawLabel)) continue;
      const id = `aab${n++}`;
      list.forEach((b) => (b.dataset['aabId'] = id));
      fields.push({ id, label: clean(rawLabel), type: 'radio', required: starred(rawLabel) || requiredWords(list[0]!.closest('ul, [role="group"], [role="radiogroup"]')!), options: list.map((b) => clean(b.textContent ?? '')) });
      continue;
    }
    if (found.matches(MENU)) {
      // Not the page's own menus: its language picker, a filter in the header. A form's question about a language
      // (Workday's Languages) has a label of its own.
      if (!visible(found) || found.closest('header, nav, footer') || found.getAttribute('aria-disabled') === 'true' || (found as HTMLButtonElement).disabled) continue;
      if (!(found as HTMLButtonElement).labels?.length && /\b(language|sprache|idioma|langue|locale)\b/i.test(`${found.getAttribute('aria-label') ?? ''} ${found.className}`)) continue;
      const rawLabel = menuLabel(found);
      if (!clean(rawLabel)) continue;
      const id = `aab${n++}`;
      found.dataset['aabId'] = id;
      const required = found.getAttribute('aria-required') === 'true' || starred(rawLabel) || /\brequired\b/i.test(found.getAttribute('aria-label') ?? '');
      fields.push({ id, label: clean(rawLabel), type: 'select', combobox: true, menu: true, required, options: [] });
      continue;
    }
    const el = found as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
    if (yesNoPairs.has(el)) continue;
    const type = el instanceof HTMLSelectElement ? 'select' : el instanceof HTMLTextAreaElement ? 'textarea' : el.type === 'range' ? 'number' : (el.type || 'text').toLowerCase();
    if (['hidden', 'submit', 'button', 'image', 'reset', 'search', 'password'].includes(type)) continue;
    if (type !== 'file' && type !== 'radio' && type !== 'checkbox' && !visible(el)) continue;
    // On a page of the form that isn't showing yet. (A styled box is hidden too, but its words are not.)
    if ((type === 'radio' || type === 'checkbox') && !el.parentElement?.getClientRects().length && ![...(el.labels ?? [])].some((l) => l.getClientRects().length) && !yesNoButtons(el as HTMLInputElement)) continue;
    // A file box is hidden on most forms, so it says nothing of itself: its form in a tab that isn't open does (Recruitee).
    if (type === 'file' && closedAround(el)) continue;
    // Invisible helper inputs that only carry a drop-down's "required" flag: no label, nothing to answer.
    if (type !== 'file' && type !== 'radio' && type !== 'checkbox' && getComputedStyle(el).opacity === '0' && (!clean(labelFor(el as HTMLElement)) || el.tabIndex < 0)) continue;

    // The code a site sends by email or text is the person's to type, whatever its boxes are called.
    if (el.getAttribute('autocomplete') === 'one-time-code' || /^(pin|otp|passcode|verification)[-_]?(code|digit|input)?([-_]?\d+)?$/i.test(el.id || (el.getAttribute('name') ?? ''))) continue;
    // A box people can't see, there to catch robots.
    if (/leave (this|it)?.{0,20}\b(blank|empty)\b|honey ?pot/i.test(labelFor(el))) continue;
    if (type !== 'file' && type !== 'radio' && type !== 'checkbox' && trap(el)) continue;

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

    // Two boxes of no name, "Yes" and "No", are one question too (Gem).
    if (type === 'checkbox' && !el.getAttribute('name') && /^yes$/i.test(clean(labelFor(el)))) {
      let box = el.parentElement;
      while (box && box.querySelectorAll('input, select, textarea').length < 2) box = box.parentElement;
      const pair = [...(box?.querySelectorAll<HTMLInputElement>('input, select, textarea') ?? [])];
      const question = pair.length === 2 && pair[1]!.type === 'checkbox' && /^no$/i.test(clean(labelFor(pair[1]!))) ? questionFor(el, pair, true) : '';
      if (clean(question)) {
        const id = `aab${n++}`;
        pair.forEach((b) => (yesNoPairs.add(b), (b.dataset['aabId'] = id)));
        fields.push({ id, label: clean(question), type: 'checkbox', group: true, required: starred(question), options: pair.map((b) => clean(labelFor(b))) });
        continue;
      }
    }

    // "Select all that apply" is one question, not one per box: checkboxes sharing a name (question_1[] on
    // Greenhouse, cards[…][field0] on Lever), or the boxes of an Ashby group, each named after its own option.
    const ashbyGroup = type === 'checkbox' ? el.closest('[data-field-path] fieldset') : null;
    const inGroup = (b: Element) => b.closest('fieldset, [role="group"]');
    // One name under a heading of their own, with nothing else in there (Breezy).
    const underHeading = (name: string): boolean => {
      const boxes = all<HTMLInputElement>(`input[type="checkbox"][name="${CSS.escape(name)}"]`);
      let box = el.parentElement;
      while (box && !boxes.every((b) => box!.contains(b))) box = box.parentElement;
      for (; boxes.length > 1 && box && !box.matches('form, body') && box.querySelectorAll('input:not([type="hidden"]), select, textarea').length === boxes.length; box = box.parentElement) {
        const heads = [...box.querySelectorAll('h1, h2, h3, h4, h5, h6')];
        if (heads.length) return heads.length === 1 && (heads[0]!.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
      }
      return false;
    };
    const headed = type === 'checkbox' && !ashbyGroup && !!el.getAttribute('name') && underHeading(el.getAttribute('name')!);
    if (type === 'checkbox' && (ashbyGroup || headed || /\]$/.test(el.getAttribute('name') ?? '') || (el.getAttribute('name') && inGroup(el)))) {
      const name = ashbyGroup?.closest('[data-field-path]')?.getAttribute('data-field-path') || el.getAttribute('name')!;
      const boxes = ashbyGroup ? [...ashbyGroup.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')] : all<HTMLInputElement>(`input[type="checkbox"][name="${CSS.escape(name)}"]`);
      // Without the brackets (Recruitee), boxes are one question only when a fieldset of their own says so.
      const together = ashbyGroup || headed || /\]$/.test(name) || (boxes.every((b) => inGroup(b) === inGroup(el)) && inGroup(el)!.querySelectorAll('input, select, textarea').length === boxes.length);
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
          options: boxes.map((b) => clean(textOf(ownLabel(b))) || b.value),
        });
        continue;
      }
    }

    if (type === 'radio') {
      const name = el.getAttribute('name') ?? `radio${n}`;
      if (seenGroups.has(name)) continue;
      seenGroups.add(name);
      const radios = all<HTMLInputElement>(`input[type="radio"][name="${CSS.escape(name)}"]`);
      const questionText = questionFor(el, radios);
      const rawLabel = questionText.trim() ? questionText : fromName(name);
      const id = `aab${n++}`;
      radios.forEach((r) => (r.dataset['aabId'] = id));
      fields.push({
        id,
        label: clean(rawLabel),
        type: 'radio',
        required: radios.some((r) => r.required) || starred(rawLabel) || requiredTitle(el),
        options: radios.map((r) => clean(textOf(ownLabel(r))) || r.value),
      });
      continue;
    }

    let rawLabel = labelFor(el);
    // Personio asks "Name" with two boxes, "First" and "Last".
    if (type === 'text' && /^\s*(first|last|middle)[\s*]*$/i.test(rawLabel)) rawLabel = `${clean(rawLabel)} name${starred(rawLabel) || starred(byIds(el, el.closest('[role="group"][aria-labelledby]')?.getAttribute('aria-labelledby') ?? '')) ? ' *' : ''}`;
    // One box under its own question ("Our privacy notice": "I agree"): the box's words alone don't say to what.
    // Lever and Ashby have no legend: the question is a title in the box's own entry.
    const entry = type === 'checkbox' ? el.closest('.application-question, [data-field-path]') : null;
    const title = entry?.querySelectorAll('input:not([type="hidden"]), select, textarea').length === 1 ? [...entry.querySelectorAll<HTMLElement>('.application-label, label')].find((l) => !l.contains(el) && !(l as HTMLLabelElement).control) : null;
    const legend = (type === 'checkbox' ? el.closest('fieldset')?.querySelector('legend') : null) ?? title;
    if (legend && clean(textOf(legend)) && (legend === title || legend.parentElement!.querySelectorAll('input, select, textarea').length === 1)) {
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
    if ((el.getAttribute('role') === 'combobox' || el.matches('.location-input') || (el.getAttribute('aria-autocomplete') === 'list' && el.closest('[aria-haspopup="listbox"]'))) && el instanceof HTMLInputElement) {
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
      ...smallBox(el, clean(rawLabel)),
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

/** A drop-down's own "nothing chosen" line, which is not an answer. */
export const PLACEHOLDER_OPTION = /^[\s–—-]*no (answer|selection)[\s–—-]*$|^(please )?(select|choose)\b.{0,20}$|^[–—-]+$|^[–—-]+\s*select\b.*$/i;
/** Elements anywhere on the page, also inside web components. */
export function deepAll<T extends Element>(selector: string, root: Document | ShadowRoot = document): T[] {
  return [...root.querySelectorAll<Element>('*')].flatMap((e) => [...(e.matches(selector) ? [e as T] : []), ...(e.shadowRoot ? deepAll<T>(selector, e.shadowRoot) : [])]);
}

/** The choices of an open type-to-search drop-down; Lever's places carry a class, not a role. */
// Oracle lists its choices as the cells of a grid; other grids on a page are tables.
export const OPTION_SELECTOR = '[role="option"], .dropdown-results .dropdown-location, html:has(input[aria-haspopup="grid"][aria-expanded="true"]) [role="grid"]:not(table) [role="gridcell"]';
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
  if (!input.matches('input')) {
    // A button that shows the choice as its own text. Its list can sit inside it, closed (Paylocity): not a choice.
    const own = input.cloneNode(true) as Element;
    own.querySelectorAll('[role="listbox"], [role="option"]').forEach((e) => e.remove());
    const shown = (own.textContent ?? '').replace(/\s+/g, ' ').trim();
    return /^[\s–—-]*((please )?(select|choose)\b.*)?$/i.test(shown) ? '' : shown;
  }
  // Oracle keeps the choice in the box itself, and drops words that weren't picked once its list closes.
  if (input.getAttribute('aria-haspopup') === 'grid') return input.getAttribute('aria-expanded') === 'true' ? '' : (input as HTMLInputElement).value.trim();
  // Paylocity shows the choice inside the box around the input.
  const wrap = input.getAttribute('role') === 'combobox' ? null : input.closest('[aria-haspopup="listbox"]');
  if (wrap) {
    const shown = (wrap.textContent ?? '').replace(/\s+/g, ' ').trim();
    return /^((please )?(select|choose)\b.*)?$/i.test(shown) ? '' : shown;
  }
  const control = input.closest('.select__control');
  if (!control) return null;
  return [...control.querySelectorAll('.select__single-value, .select__multi-value')].map((e) => (e.textContent ?? '').trim()).join(', ');
}

/** A calendar day (yyyy-mm-dd) as a box wants it: a date box takes it as it is, a text box in the order its hint shows. */
export function dateFor(inputType: string, placeholder: string | null, iso: string): string {
  if (inputType === 'date') return iso;
  const [y = '', m = '', d = ''] = iso.split('-');
  if (placeholder && /^\W*mm?\W+yy(yy)?\W*$/i.test(placeholder)) return placeholder.trim().replace(/y+/i, (w) => (w.length > 2 ? y : y.slice(2))).replace(/m+/i, m);
  const hint = placeholder && /m/i.test(placeholder) && /d/i.test(placeholder) && /y/i.test(placeholder) ? placeholder : 'mm/dd/yyyy';
  return hint.replace(/y+/i, (w) => (w.length > 2 ? y : y.slice(2))).replace(/m+/i, m).replace(/d+/i, d).trim();
}

const letters = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const amount = (s: string) => (/^[\s$£€]*\d[\d,]*(\.\d+)?\s*$/.test(s) ? Number(s.replace(/[^\d.]/g, '')) : null);
const address = (s: string) => s.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/+$/, '');
/** Whether a box still says what was written. A page may format it ("5550100100" → "(555) 010-0100", "+1 555…", "75000" → "$75,000.00", a link without its "https://www."). */
export function sameText(type: string, now: string, written: string): boolean {
  const [a, b] = [letters(now), letters(written)];
  // "303-555-0188" read as "+30 35550188" (Recruitee): the same digits, another country's number.
  if (a === b && /^\d{10}$/.test(b) && now.trim().startsWith('+') && !written.trim().startsWith('+')) return false;
  // As amounts when both are: "1.5" is not "15".
  const [x, y] = [amount(now), amount(written)];
  if (type !== 'tel' && x !== null && y !== null) return x === y;
  if (/^(?:https?:\/\/|www\.)/i.test(written.trim()) && address(now) === address(written)) return true;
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
