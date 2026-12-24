/** My answers: type the usual form answers once, copy them with one tap. Saved as typed, in this browser only. */
import { COMMON_QUESTIONS, contactAnswers, MAX_ANSWER_LENGTH, MAX_ANSWERS, MAX_QUESTION_LENGTH, sameQuestion, withAnswer } from '../answers.ts';
import { esc } from '../shared.ts';
import { copyFrom } from './copy.ts';
import { mountStory } from './story.ts';
import { boot, getAnswers, getResume, setAnswers } from './local.ts';

const { base } = boot();
const root = document.getElementById('answers-root')!;
const BLOCKED = 'This browser isn’t letting the site save anything (private window or storage turned off).';

const isCommon = (q: string) => COMMON_QUESTIONS.some((c) => sameQuestion(c.q, q));

function row(q: string, a: string, hint = ''): string {
  return `<li class="answer" data-q="${esc(q)}"><label><span>${esc(q)}</span><textarea rows="1" maxlength="${MAX_ANSWER_LENGTH}" placeholder="${esc(hint)}">${esc(a)}</textarea></label>
<button class="btn ghost sm" type="button" data-copy aria-label="Copy: ${esc(q)}"${a ? '' : ' disabled'}><span data-copy-label>Copy</span></button>${isCommon(q) ? '' : `<button class="linkish x" type="button" data-remove aria-label="Remove: ${esc(q)}">×</button>`}</li>`;
}

function draw() {
  const saved = getAnswers();
  const contact = contactAnswers(getResume()?.master.contact);
  const common = COMMON_QUESTIONS.map((c) => row(c.q, saved.find((s) => sameQuestion(s.q, c.q))?.a ?? '', c.hint)).join('');
  const own = saved.filter((s) => !isCommon(s.q)).map((s) => row(s.q, s.a)).join('');
  root.innerHTML = `<ul class="answers">${common}${own}</ul>
<form class="answer-add" id="answer-add"><h2>Add another</h2>
<label class="sr" for="new-q">Question</label><input id="new-q" type="text" maxlength="${MAX_QUESTION_LENGTH}" placeholder="Question, e.g. Do you have a car?" autocomplete="off" required>
<label class="sr" for="new-a">Your answer</label><input id="new-a" type="text" maxlength="${MAX_ANSWER_LENGTH}" placeholder="Your answer" autocomplete="off" required>
<button class="btn solid sm" type="submit">Add</button></form>
<h2>From your resume</h2>${
    contact.length
      ? `<ul class="copy-chips">${contact.map((c) => `<li><button type="button" class="chip" data-text="${esc(c.a)}"><b>${esc(c.q)}</b> <span data-copy-label>${esc(c.a)}</span></button></li>`).join('')}</ul><p class="small"><a href="${base}resume/">Change these on my resume</a></p>`
      : `<p class="small"><a href="${base}resume/">Add my resume</a> to copy your name, email and phone too.</p>`
  }`;
}

const stories = document.getElementById('story-root')!;
const status = document.getElementById('answers-status')!;
let quiet = 0;
function save(q: string, a: string): boolean {
  const ok = setAnswers(withAnswer(getAnswers(), q, a));
  status.textContent = ok ? 'Saved' : BLOCKED;
  clearTimeout(quiet);
  if (ok) quiet = window.setTimeout(() => (status.textContent = ''), 1500);
  return ok;
}

root.addEventListener('input', (e) => {
  const t = e.target as HTMLElement;
  const li = t.closest<HTMLElement>('.answer');
  if (!li || !(t instanceof HTMLTextAreaElement)) return;
  save(li.dataset['q']!, t.value);
  li.querySelector<HTMLButtonElement>('[data-copy]')!.disabled = !t.value.trim();
});
root.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
  if (!b) return;
  if (b.dataset['text'] !== undefined) return void copyFrom(b, b.dataset['text']);
  const li = b.closest<HTMLElement>('.answer');
  if (!li) return;
  const box = li.querySelector('textarea')!;
  if (b.dataset['copy'] !== undefined) return void copyFrom(b, box.value.trim(), () => box.select());
  if (b.dataset['remove'] !== undefined) {
    save(li.dataset['q']!, '');
    draw();
    root.querySelector<HTMLElement>('#new-q')?.focus({ preventScroll: true });
  }
});
root.addEventListener('submit', (e) => {
  e.preventDefault();
  const q = root.querySelector<HTMLInputElement>('#new-q')!.value.trim();
  const a = root.querySelector<HTMLInputElement>('#new-a')!.value.trim();
  if (!q || !a) return;
  if (getAnswers().length >= MAX_ANSWERS) {
    status.textContent = `You can keep ${MAX_ANSWERS} answers. Remove one first.`;
    return;
  }
  if (!save(q, a)) return;
  draw();
  root.querySelector<HTMLElement>('#new-q')?.focus({ preventScroll: true });
});
// Changed in another tab: show it, unless something is being typed here.
window.addEventListener('storage', () => {
  if (!root.contains(document.activeElement)) draw();
  if (!stories.contains(document.activeElement)) mountStory(stories, base);
});
draw();
mountStory(stories, base);
