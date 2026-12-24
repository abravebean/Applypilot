/** The quick tour: four short cards on what the site does. Opened only when asked for; nothing about it is stored. */
import { esc } from '../shared.ts';

const row = (title: string, where: string, end: string) => `<div class="t-row"><span><b>${title}</b><small>${where}</small></span>${end}</div>`;
const CARDS: Array<{ title: string; text: string; art: string }> = [
  {
    title: 'Search any job',
    text: 'Type a job, a city or both. Press ☆ to save one, ✕ to hide it.',
    art: `<div class="t-search">warehouse in Dallas</div>${row('Warehouse Associate', 'Dallas, TX', '<i>☆ ✕</i>')}`,
  },
  {
    title: 'See your best matches first',
    text: 'Add your resume once. It stays in your browser.',
    art: row('Office Assistant', 'Matches your resume', '<em>92%</em>') + row('Receptionist', 'Matches most of it', '<em>78%</em>'),
  },
  {
    title: 'Get an apply kit for each job',
    text: 'Open a job and press “Get my apply kit”. It uses only what’s on your resume.',
    art: '<ul><li>Resume made for the job</li><li>Cover letter</li><li>Your answers, ready to copy</li></ul>',
  },
  {
    title: 'Keep track in My jobs',
    text: 'Mark a job as applied. A week later, we’ll remind you there to follow up.',
    art: '<div class="t-steps"><span>Saved</span><span>Applied</span><span>Interview</span><span>Offer</span></div>',
  },
];

/** `resume`: they already have one saved here, so the last card doesn't ask for it. */
export function openTour(dialog: HTMLDialogElement, base: string, resume: boolean): void {
  let at = 0;
  const go = (to: number) => {
    at = to;
    draw();
    dialog.querySelector<HTMLElement>('#tour-h')!.focus(); // read out, and the keyboard stays in the card
  };
  const draw = () => {
    const c = CARDS[at]!;
    const last = at === CARDS.length - 1;
    dialog.innerHTML = `<div class="guide tour">
<div class="g-top"><span class="g-step">${at + 1} of ${CARDS.length}</span><button type="button" class="linkish" data-skip>${last ? 'Close' : 'Skip'}</button></div>
<div class="g-bar" aria-hidden="true"><span style="width:${((at + 1) / CARDS.length) * 100}%"></span></div>
<div class="t-art" aria-hidden="true">${c.art}</div>
<h2 id="tour-h" tabindex="-1">${c.title}</h2><p>${c.text}</p>
<div class="g-nav">${at ? '<button type="button" class="btn ghost" data-back>Back</button>' : ''}<span></span>${last ? `${resume ? '' : `<a class="btn ghost" href="${esc(base)}resume/">Add resume</a>`}<button type="button" class="btn solid" data-done>Find jobs</button>` : '<button type="button" class="btn solid" data-next>Next</button>'}</div>
</div>`;
    dialog.querySelector('[data-skip]')!.addEventListener('click', () => dialog.close());
    dialog.querySelector('[data-back]')?.addEventListener('click', () => go(at - 1));
    dialog.querySelector('[data-next]')?.addEventListener('click', () => go(at + 1));
    dialog.querySelector('[data-done]')?.addEventListener('click', () => {
      dialog.close();
      document.querySelector<HTMLElement>('#q')?.focus();
    });
  };
  draw();
  if (!dialog.open) dialog.showModal();
  dialog.querySelector<HTMLElement>('#tour-h')!.focus();
}
