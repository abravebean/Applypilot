import { scan } from '../ranking/keyword-scan.ts';
import { hasResult, type StoryLine, type StoryTopic } from './story.ts';
import { firstPerson } from './why-here.ts';

/**
 * Which of the person's own resume lines can start a "Tell us about a time" story (story.ts). Kept apart from the
 * stories themselves, which the form filler also reads: this part needs the posting reader, and the filler stays small.
 */

interface Role { title: string; company: string; bullets: ReadonlyArray<{ text: string }> }
interface Project { name: string; bullets: ReadonlyArray<{ text: string }> }
export interface StoryResume { experience: readonly Role[]; projects: readonly Project[] }

const squash = (s: string) => s.replace(/\s+/g, ' ').trim();
const FEW_WORDS = 3;
/** "Fixed income reporting" is a trade, not a repair. */
const NO_VERB = /^fixed[- ](income|assets?|price|rate|term|cost)/i;

/** "I was responsible for ..." is how that line is said; other lines without a plain verb can't start a story. */
const said = (line: string) => NO_VERB.test(line) ? null : firstPerson(line) ?? (/^responsible for \w/i.test(line) ? `I was r${line.slice(1)}` : null);

/**
 * The person's lines that may be about this topic, the likeliest first. Empty when none is: they tell it themselves.
 * `job` puts lines that show what its posting asks for ahead.
 */
export function storyLines(resume: StoryResume, topic: StoryTopic, job?: { title: string; company: string; description?: string }): StoryLine[] {
  const { shows } = topic;
  if (!shows) return [];
  const places = [
    ...resume.experience.map((e) => {
      const [title, company] = [squash(e.title), squash(e.company)];
      return { at: company ? `At ${company}` : `As ${title}`, scene: company ? `This was at ${company}${title ? `, in my job as ${title}` : ''}.` : `This was in my job as ${title}.`, bullets: e.bullets };
    }),
    ...resume.projects.map((p) => ({ at: `In my project ${squash(p.name)}`, scene: `This was in my project ${squash(p.name)}.`, bullets: p.bullets })),
  ];
  return places
    .flatMap(({ at, scene, bullets }) =>
      bullets.flatMap((b) => {
        const line = squash(b.text).replace(/[\s.;,]+$/, '');
        const text = line.split(' ').length >= FEW_WORDS && shows.test(line) ? said(line) : null;
        if (!text) return [];
        const asked = job?.description ? scan(line, job.description, job.title, job.company).matched.length : 0;
        return [{ line: { text, at, scene }, rank: asked + (hasResult(text) ? 1 : 0) }];
      }),
    )
    .sort((a, b) => b.rank - a.rank)
    .map((x) => x.line);
}
