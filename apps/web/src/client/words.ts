/** Job words a visitor can tap: marked in the title and posting with a dotted line, explained right under when pressed. */
import { explainWords } from '../job-words.ts';

let n = 0;

function mark(el: Element, used: Set<string>): number {
  const texts: Text[] = [];
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) texts.push(walk.currentNode as Text);
  let found = 0;
  for (const t of texts) {
    const pieces = explainWords(t.data, used);
    if (pieces.every((p) => typeof p === 'string')) continue;
    t.replaceWith(
      ...pieces.map((p) => {
        if (typeof p === 'string') return p;
        found++;
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'word';
        b.textContent = p.word;
        b.dataset['means'] = p.means;
        b.setAttribute('aria-expanded', 'false');
        return b;
      }),
    );
  }
  return found;
}

/** Marks the words on a job page that was just drawn, and says once that they can be tapped. */
export function setupWords(root: HTMLElement): void {
  const used = new Set<string>();
  const title = root.querySelector('h1');
  const desc = root.querySelector('.desc');
  if (title) mark(title, used);
  // Headings stay plain: a button in one reads as a link to somewhere.
  let found = 0;
  for (const el of desc?.querySelectorAll('p, li') ?? []) found += mark(el, used);
  if (found) {
    const hint = document.createElement('p');
    hint.className = 'word-hint muted small';
    hint.textContent = 'Tap a dotted word to see what it means.';
    desc!.before(hint);
  }
  for (const b of root.querySelectorAll<HTMLButtonElement>('.word')) b.addEventListener('click', () => toggle(b));
}

function toggle(b: HTMLButtonElement): void {
  const open = b.getAttribute('aria-expanded') === 'true';
  b.setAttribute('aria-expanded', String(!open));
  if (open) {
    document.getElementById(b.getAttribute('aria-controls')!)?.remove();
    b.removeAttribute('aria-controls');
    return;
  }
  const note = document.createElement('span');
  note.className = 'word-means';
  note.id = `word-${++n}`;
  note.setAttribute('role', 'status');
  const head = b.closest('.job-head');
  // After the whole paragraph or line, so the sentence stays in one piece; under the header for a word in the title.
  if (head) head.after(note);
  else b.closest('p, li')!.append(note);
  const word = document.createElement('b');
  word.textContent = b.textContent;
  note.append(word, `: ${b.dataset['means']}`);
  b.setAttribute('aria-controls', note.id);
}
