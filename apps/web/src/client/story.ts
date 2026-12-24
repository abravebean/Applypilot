/**
 * "Tell us about a time when…": pick a question, start from a line of your resume, fill in what the resume doesn't
 * say, copy it short, medium or long. On My answers and in the apply kit. Kept in this browser only.
 */
import { NO_PARTS, STORY_ASKS, STORY_LENGTHS, STORY_TOPICS, storyParts, storyTopic, MAX_PART, writeStory, type SavedStory, type StoryLength, type StoryLine, type StoryPart } from '@applypilot/core/tailoring/story.ts';
import { storyLines } from '@applypilot/core/tailoring/story-lines.ts';
import { esc } from '../shared.ts';
import { copyFrom } from './copy.ts';
import { getResume, getStories, setStories } from './local.ts';

/** Short, Medium, Long: pressed is the one shown. */
export const lengthChips = (now: StoryLength, all: readonly StoryLength[] = STORY_LENGTHS) =>
  `<div class="lengths" role="group" aria-label="Length">${all.map((l) => `<button type="button" class="chip" data-length="${l}" aria-pressed="${l === now}">${l[0]!.toUpperCase()}${l.slice(1)}</button>`).join('')}</div>`;

/** The dots stand for the rest of a long resume line in the drop-down. */
const cut = (s: string) => (s.length > 90 ? `${s.slice(0, 89).trimEnd()}…` : s);
const finished = (s: SavedStory | undefined) => !!s && !writeStory(s.parts, 'medium', s.scene ? s : undefined).blanks;

export function mountStory(box: HTMLElement, base: string, job?: { title: string; company: string; description?: string }): void {
  let length: StoryLength = 'medium';
  let story: SavedStory;
  let lines: StoryLine[] = [];

  function pick(topic: string) {
    const master = getResume()?.master;
    lines = master ? storyLines(master, storyTopic(topic)!, job) : [];
    const saved = getStories().find((s) => s.topic === topic);
    const first = lines[0];
    story = saved ?? { topic, line: first?.text ?? '', at: first?.at ?? '', scene: first?.scene ?? '', parts: { ...NO_PARTS, did: first?.text ?? '' } };
    // The resume changed since: the line this story started from stays on offer.
    if (story.line && !lines.some((l) => l.text === story.line && l.scene === story.scene)) lines = [{ text: story.line, at: story.at, scene: story.scene }, ...lines];
  }

  /** Only what the person wrote is kept: an untouched draft is made again from the resume each time. */
  function save() {
    const own = (Object.keys(story.parts) as StoryPart[]).some((p) => story.parts[p].trim() && !(p === 'did' && story.parts.did === story.line));
    const others = getStories().filter((s) => s.topic !== story.topic);
    const ok = setStories(own ? [...others, story] : others);
    box.querySelector('[data-story-note]')!.textContent = ok ? note() : 'This browser isn’t letting the site save anything (private window or storage turned off).';
  }

  const made = () => writeStory(story.parts, length, story.scene ? story : undefined);
  function note(): string {
    const { blanks, text } = made();
    return blanks ? `Fill in the ${blanks === 1 ? 'marked part' : `${blanks} marked parts`} to copy it.` : `${text.length} characters`;
  }
  function preview() {
    const { pieces, blanks } = made();
    box.querySelector('[data-story-out]')!.innerHTML = pieces.map((p) => (p.blank ? `<mark>${esc(p.text)}</mark>` : esc(p.text))).join(' ');
    box.querySelector<HTMLButtonElement>('[data-story-copy]')!.disabled = blanks > 0;
    box.querySelector('[data-story-note]')!.textContent = note();
  }

  function draw(focus?: string) {
    const saved = getStories();
    const at = lines.findIndex((l) => l.text === story.line && l.scene === story.scene);
    const start = lines.length
      ? `<label>Start from<select data-story-line>${lines.map((l, i) => `<option value="${i}"${i === at ? ' selected' : ''}>${esc(cut(`${l.at}: ${l.text}`))}</option>`).join('')}<option value="own"${at < 0 ? ' selected' : ''}>Another time</option></select></label>`
      : `<p class="muted small">${getResume() ? 'Your resume doesn’t show one, so tell it in your own words.' : job ? 'Tell it in your own words.' : `<a href="${base}resume/">Add my resume</a> to start from your own work, or tell it here.`}</p>`;
    box.innerHTML = `<h3 class="kit-h">“Tell us about a time when…”</h3>
<div class="story"><label>Question<select data-story-topic>${STORY_TOPICS.map((t) => `<option value="${t.id}"${t.id === story.topic ? ' selected' : ''}>${esc(t.when)}${finished(saved.find((s) => s.topic === t.id)) ? ' ✓' : ''}</option>`).join('')}</select></label>
${start}
${lengthChips(length)}
${storyParts(length).map((p) => `<label>${STORY_ASKS[p].ask}<textarea rows="1" maxlength="${MAX_PART}" data-part="${p}">${esc(story.parts[p])}</textarea></label>`).join('')}
<p class="story-out" data-story-out></p>
<div class="row-btns"><button class="btn solid" type="button" data-story-copy>Copy answer</button> <span class="muted small" data-story-note></span></div></div>`;
    preview();
    if (focus) box.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true });
  }

  // Set, not added: mounting again on the same box replaces the old handlers.
  box.oninput = (e) => {
    const t = e.target;
    if (!(t instanceof HTMLTextAreaElement)) return;
    story = { ...story, parts: { ...story.parts, [t.dataset['part'] as StoryPart]: t.value } };
    preview();
    save();
  };
  box.onchange = (e) => {
    const t = e.target;
    if (!(t instanceof HTMLSelectElement)) return;
    if (t.dataset['storyTopic'] !== undefined) {
      pick(t.value);
      return draw('[data-story-topic]');
    }
    const line = t.value === 'own' ? undefined : lines[Number(t.value)];
    // What they typed stays when they move to a time of their own; only the resume's words go.
    const did = line ? line.text : story.parts.did === story.line ? '' : story.parts.did;
    story = { ...story, line: line?.text ?? '', at: line?.at ?? '', scene: line?.scene ?? '', parts: { ...story.parts, did } };
    draw('[data-story-line]');
    save();
  };
  box.onclick = (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (b?.dataset['length']) {
      length = b.dataset['length'] as StoryLength;
      draw(`[data-length=${length}]`);
    } else if (b?.dataset['storyCopy'] !== undefined) {
      void copyFrom(b, made().text, () => getSelection()?.selectAllChildren(box.querySelector('[data-story-out]')!));
    }
  };

  pick(STORY_TOPICS[0]!.id);
  draw();
}
