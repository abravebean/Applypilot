/**
 * "Help me search": a few short questions that set the jobs page's filters. Answers live only in this
 * page's memory while the dialog is open; nothing is saved or sent. The result is ordinary filters in the URL.
 */
import { NEARBY } from '../near.ts';
import { esc, FIELD_LABELS, KIND_LABELS, LEVEL_LABELS, placesFor, TERM_LABELS, WORKPLACE_LABELS, type Filters, type Kind, type Term } from '../shared.ts';
import type { Field, Level, Workplace } from '@applypilot/crawler/src/types.ts';

export interface GuideHost {
  /** Filters the questions start from (the page's current ones, minus what the questions ask). */
  start: Filters;
  /** Fields in the order to offer them (most jobs first). */
  fields: Field[];
  /** City hubs the index lists, most jobs first. */
  places: string[];
  count: (f: Filters) => number;
  done: (f: Filters) => void;
}

interface Choice<T extends string> {
  value: T;
  label: string;
  hint?: string;
}

interface Step {
  key: string;
  question: string;
  help?: string;
  show?: (f: Filters) => boolean;
  render: (f: Filters) => string;
  read: (el: HTMLElement, f: Filters) => Filters;
}

const fmt = (n: number) => n.toLocaleString('en-US');

function choices<T extends string>(name: string, list: Choice<T>[], picked: readonly string[], multi = true): string {
  return `<div class="g-choices" role="group">${list
    .map(
      (c) =>
        `<label class="g-choice"><input type="${multi ? 'checkbox' : 'radio'}" name="${name}" value="${esc(c.value)}"${picked.includes(c.value) ? ' checked' : ''}><span>${esc(c.label)}${c.hint ? `<small>${esc(c.hint)}</small>` : ''}</span></label>`,
    )
    .join('')}</div>`;
}
const picked = (el: HTMLElement, name: string) => [...el.querySelectorAll<HTMLInputElement>(`input[name="${name}"]:checked`)].map((i) => i.value);

const PAY = [0, 40, 60, 80, 100, 150, 200];

export function openGuide(dialog: HTMLDialogElement, host: GuideHost): void {
  let f: Filters = { ...host.start, fields: [], levels: [], noExperience: false, quickApply: false, terms: [], places: [], within: 0, states: [], orRemote: false, workplaces: [], kinds: [], payMin: 0, q: '', exact: false, company: '', region: 'us' };
  let cities: string[] = [];

  const steps: Step[] = [
    {
      key: 'field',
      question: 'What kind of work are you looking for?',
      help: 'Pick as many as you like, or skip to see every field.',
      render: (g) => choices('g-field', host.fields.map((x) => ({ value: x, label: FIELD_LABELS[x] })), g.fields),
      read: (el, g) => ({ ...g, fields: picked(el, 'g-field') as Field[] }),
    },
    {
      key: 'level',
      question: 'Where are you in your career?',
      render: (g) =>
        choices(
          'g-level',
          [
            { value: 'intern', label: LEVEL_LABELS.intern, hint: 'Student or recent grad' },
            { value: 'entry', label: LEVEL_LABELS.entry, hint: '0 to 2 years' },
            { value: 'mid', label: LEVEL_LABELS.mid, hint: 'A few years in' },
            { value: 'senior', label: LEVEL_LABELS.senior, hint: 'Experienced' },
            { value: 'lead', label: LEVEL_LABELS.lead, hint: 'Leading people or teams' },
          ],
          g.levels,
        ),
      read: (el, g) => {
        const levels = picked(el, 'g-level') as Level[];
        return { ...g, levels, terms: levels.includes('intern') ? g.terms : [] };
      },
    },
    {
      key: 'term',
      question: 'Which internship term?',
      help: 'Matches internships whose title names the term. Skip to see every internship.',
      show: (g) => g.levels.includes('intern'),
      render: (g) => choices('g-term', (Object.keys(TERM_LABELS) as Term[]).map((x) => ({ value: x, label: TERM_LABELS[x] })), g.terms),
      read: (el, g) => ({ ...g, terms: picked(el, 'g-term') as Term[] }),
    },
    {
      key: 'where',
      question: 'Where do you want to work?',
      help: 'Type any US city with its state, like “Dallas, Texas”. Towns within 25 miles are included.',
      render: (g) => `<div class="city-add"><label class="sr" for="g-city">US city</label><input id="g-city" type="text" list="city-list" placeholder="City, state" autocomplete="off" enterkeyhint="done"><button type="button" class="btn ghost sm" data-add-city>Add</button></div>
<p class="muted small" id="g-city-msg" aria-live="polite"></p>
<div class="g-cities">${cities.map((c) => `<button type="button" class="chip" data-drop="${esc(c)}" aria-label="Remove ${esc(c)}">${esc(c)} <span aria-hidden="true">×</span></button>`).join('')}</div>
<label class="g-check"><input type="checkbox" name="g-remote"${g.orRemote ? ' checked' : ''}> Remote jobs are fine too</label>`,
      read: (el, g) => ({ ...g, places: [...cities], within: cities.length ? NEARBY : 0, orRemote: cities.length > 0 && picked(el, 'g-remote').length > 0 }),
    },
    {
      key: 'workplace',
      question: 'How do you want to work?',
      show: (g) => g.places.length === 0,
      render: (g) => choices('g-wp', (['remote', 'hybrid', 'onsite'] as const).map((x) => ({ value: x, label: WORKPLACE_LABELS[x] })), g.workplaces),
      read: (el, g) => ({ ...g, workplaces: picked(el, 'g-wp') as Workplace[] }),
    },
    {
      key: 'kind',
      question: 'What type of job?',
      show: (g) => !(g.levels.length === 1 && g.levels[0] === 'intern'),
      render: (g) => choices('g-kind', (['full', 'part', 'contract'] as Kind[]).map((x) => ({ value: x, label: KIND_LABELS[x] })), g.kinds),
      read: (el, g) => ({ ...g, kinds: picked(el, 'g-kind') as Kind[] }),
    },
    {
      key: 'pay',
      question: 'Lowest pay you’d take?',
      help: 'Only jobs that state their pay can be checked, so picking a number hides jobs that don’t say.',
      render: (g) =>
        choices(
          'g-pay',
          PAY.map((k) => ({ value: String(k * 1000), label: k ? `$${k}k a year` : 'Any pay' })),
          [String(g.payMin)],
          false,
        ),
      read: (el, g) => ({ ...g, payMin: Number(picked(el, 'g-pay')[0]) || 0 }),
    },
  ];

  let at = 0;
  const visible = () => steps.filter((s) => !s.show || s.show(f));

  const draw = () => {
    const list = visible();
    const step = list[at]!;
    const last = at === list.length - 1;
    dialog.innerHTML = `<form method="dialog" class="guide">
<div class="g-top"><span class="g-step">Question ${at + 1} of ${list.length}</span><button type="button" class="g-close" data-close aria-label="Close">×</button></div>
<div class="g-bar" aria-hidden="true"><span style="width:${Math.round(((at + 1) / list.length) * 100)}%"></span></div>
<h2 id="guide-h">${esc(step.question)}</h2>${step.help ? `<p class="muted small">${esc(step.help)}</p>` : ''}
<div class="g-body">${step.render(f)}</div>
<p class="g-count" aria-live="polite"></p>
<div class="g-nav"><button type="button" class="btn ghost" data-back${at === 0 ? ' disabled' : ''}>Back</button><span></span><button type="button" class="link" data-skip>Skip</button><button type="button" class="btn solid" data-next>${last ? 'Show jobs' : 'Next'}</button></div>
</form>`;
    const body = dialog.querySelector<HTMLElement>('.g-body')!;
    const countEl = dialog.querySelector<HTMLElement>('.g-count')!;
    const recount = () => {
      const n = host.count(step.read(body, f));
      countEl.innerHTML = `<strong>${fmt(n)}</strong> ${n === 1 ? 'job matches' : 'jobs match'} so far${n === 0 ? ' · try fewer choices' : ''}`;
    };
    body.addEventListener('change', recount);
    const addCity = () => {
      const input = body.querySelector<HTMLInputElement>('#g-city')!;
      const msg = body.querySelector<HTMLElement>('#g-city-msg')!;
      const found = placesFor(input.value, host.places);
      if (!input.value.trim()) return;
      if (!found.length) {
        msg.textContent = `We couldn’t find “${input.value.trim()}” as a US city. Add the state, like “Plano, Texas”.`;
        return;
      }
      f = step.read(body, f);
      cities = [...new Set([...cities, ...found])];
      f = { ...f, places: [...cities] };
      draw();
      dialog.querySelector<HTMLInputElement>('#g-city')?.focus();
    };
    body.querySelector('[data-add-city]')?.addEventListener('click', addCity);
    body.querySelector<HTMLInputElement>('#g-city')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        addCity();
      }
    });
    for (const b of body.querySelectorAll<HTMLButtonElement>('[data-drop]')) {
      b.addEventListener('click', () => {
        cities = cities.filter((c) => c !== b.dataset.drop);
        f = { ...step.read(body, f), places: [...cities] };
        draw();
      });
    }
    const go = (delta: number, keep: boolean) => {
      f = keep ? step.read(body, f) : f;
      const next = visible();
      // Steps can appear or disappear with an answer (internship term); stay on the same question by key.
      const i = next.findIndex((s) => s.key === step.key);
      at = Math.max(0, (i < 0 ? at : i) + delta);
      if (at >= next.length) {
        dialog.close();
        host.done(f);
        return;
      }
      draw();
    };
    dialog.querySelector('[data-next]')!.addEventListener('click', () => go(1, true));
    dialog.querySelector('[data-skip]')!.addEventListener('click', () => go(1, false));
    dialog.querySelector('[data-back]')!.addEventListener('click', () => go(-1, true));
    dialog.querySelector('[data-close]')!.addEventListener('click', () => dialog.close());
    recount();
    (body.querySelector<HTMLElement>('input') ?? dialog.querySelector<HTMLElement>('[data-next]'))!.focus();
  };

  draw();
  if (!dialog.open) dialog.showModal();
}
