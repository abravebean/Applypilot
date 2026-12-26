import type { MasterResume } from '@applypilot/core/config/schema.ts';
import { classifyLines } from '@applypilot/core/ranking/sections.ts';
import { findSkills, resumeSkillDefs, SKILL_KIND, skillMentions } from '@applypilot/core/ranking/skills.ts';
import { linesOf, requirementsOf } from './lab/requirements.ts';

/**
 * Interview practice for one job, made in the browser from the posting and the person's own resume.
 * Questions come from fixed templates (they are practice questions, not ones the employer said it will ask).
 * A resume line is offered only when it names the same skill as the ask, and is shown word for word: it is a line
 * to talk about, never a claim that it proves the requirement. Nothing is stored.
 */
export interface PrepItem {
  /** The posting's line, as written. */
  ask: string;
  question: string;
  /** The skill both the ask and the line name, when there is one, spelled as the posting writes it. */
  skill?: string;
  /** True when the resume names the skill somewhere (skills list, summary, certifications, education) but no job or project line does. */
  listedOnly?: boolean;
  /** The person's own line that names that skill, verbatim, and where it is on their resume. */
  line?: { text: string; where: string };
}

export const MAX_QUESTIONS = 6;

const THEMES: Array<[RegExp, string]> = [
  [/\b(lead|led|leading|manag(e|er|ing)|supervis|mentor|coach)/i, 'Tell me about a time you led people or a project. What did you do, and how did it turn out?'],
  [/\b(customer|client|patient|guest|member|student)s?\b/i, 'Tell me about a time you helped a customer, patient or client who was upset or had a hard problem.'],
  [/\b(communicat|present|writ(e|ing|ten)|explain|stakeholder)/i, 'Give an example of explaining something complicated to someone. How did you make sure they understood?'],
  [/\b(team|collaborat|cross-functional|partner)/i, 'Tell me about a time you worked with others toward a shared goal. What was your part?'],
  [/\b(fast-paced|deadline|prioriti|multitask|pressure|busy)/i, 'Tell me about a time you had too much to do. How did you decide what came first?'],
  [/\b(detail|accura|quality|safety|complian|regulat)/i, 'Tell me about a time you caught a mistake or kept something safe and correct.'],
  [/\b(problem|troubleshoot|analy[sz]|debug|solv|improv)/i, 'Walk me through a problem you solved. How did you find the cause, and what changed after?'],
];

/**
 * A practice question for one skill, in the posting's own words for it ("SQL", "Class A CDL"). A kind of work
 * the posting names by the job that does it ("bartender", "line cook") is asked about by its plain name
 * ("bartending", "cooking"), so the question reads as a sentence.
 */
function skillQuestion(name: string, words: string): string {
  const kind = SKILL_KIND.get(name) ?? 'tool';
  if (kind === 'credential') return `They ask for “${words}”. Tell me about yours: when you earned it, and where you have used it since.`;
  if (kind === 'practice') {
    const plainName = /^[a-z]+( [a-z]+)*$/.test(name) && (name.includes(' ') || name.length >= 5);
    const work = plainName && words.toLowerCase() !== name ? name : words;
    return `Tell me about your experience with ${work}. What did you do, and how did it turn out?`;
  }
  return `Tell me about a time you used ${words}. What was the situation, and what was the result?`;
}

/**
 * Glassdoor's keyword search page for a company's interview questions. A plain link the person opens themselves in
 * a new tab: the site never fetches Glassdoor (its terms forbid scraping). Pattern: lower-case name with runs of
 * anything but letters and digits as one hyphen, then SRCH_KE0,<length of that slug>. '' when the name has no letters or digits.
 */
export function glassdoorInterviewUrl(company: string): string {
  const slug = company.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return slug ? `https://www.glassdoor.com/Interview/${slug}-interview-questions-SRCH_KE0,${slug.length}.htm` : '';
}

/**
 * LinkedIn's people search for a company, limited to the person's own connections and theirs. Like the Glassdoor
 * link, the person opens it themselves in a new tab, signed in as themselves: the site never reads LinkedIn.
 */
export function linkedinPeopleUrl(company: string): string {
  const name = company.replace(/\s+/g, ' ').trim();
  return name ? `https://www.linkedin.com/search/results/people/?${new URLSearchParams({ keywords: name, network: '["F","S"]' })}` : '';
}

/** The same search for the company's recruiters, known to the person or not. */
export function linkedinRecruitersUrl(company: string): string {
  const name = company.replace(/\s+/g, ' ').trim();
  return name ? `https://www.linkedin.com/search/results/people/?${new URLSearchParams({ keywords: `${name} recruiter` })}` : '';
}

/** The same search for one job title there, such as the manager the posting says the job reports to. */
export function linkedinJobTitleUrl(company: string, title: string): string {
  const name = company.replace(/\s+/g, ' ').trim();
  return name ? `https://www.linkedin.com/search/results/people/?${new URLSearchParams({ keywords: `${name} ${title}` })}` : '';
}

/** Everyone gets these; they don't depend on the posting. */
export function standardQuestions(company: string): string[] {
  return ['Tell me about yourself.', `Why do you want to work at ${company}?`, 'What is a strength you would bring, and something you are working to get better at?'];
}

export function interviewPrep(description: string, master: MasterResume | null): PrepItem[] {
  const asks = requirementsOf(classifyLines(linesOf(description)));
  const extra = master ? resumeSkillDefs(master.skills.flatMap((g) => g.items)) : [];
  const lines = master
    ? [
        ...master.experience.flatMap((e) => e.bullets.map((b) => ({ text: b.text, where: [e.title, e.company].filter(Boolean).join(', ') }))),
        ...master.projects.flatMap((p) => p.bullets.map((b) => ({ text: b.text, where: p.name }))),
      ].map((l) => ({ ...l, skills: findSkills(l.text, extra) }))
    : [];
  const anywhere = master
    ? findSkills([...master.summaries.map((x) => x.text), ...master.skills.flatMap((g) => g.items), ...master.certifications, ...master.education.map((e) => e.line)].join('\n'), extra)
    : new Set<string>();
  const out: PrepItem[] = [];
  const usedSkills = new Set<string>();
  const usedQuestions = new Set<string>();
  for (const { text: ask } of asks) {
    if (out.length >= MAX_QUESTIONS) break;
    // The ask's first skill not already asked about: one question per skill.
    const mention = skillMentions(ask, extra, description).find((m) => !usedSkills.has(m.name));
    const skill = mention?.name;
    let question: string;
    if (mention) question = skillQuestion(mention.name, mention.text);
    else {
      const theme = THEMES.find(([re]) => re.test(ask));
      if (!theme || usedQuestions.has(theme[1])) continue;
      question = theme[1];
    }
    if (usedQuestions.has(question)) continue;
    usedQuestions.add(question);
    if (skill) usedSkills.add(skill);
    const line = skill ? lines.find((l) => l.skills.has(skill)) : undefined;
    out.push({
      ask,
      question,
      ...(mention ? { skill: mention.text } : {}),
      ...(line ? { line: { text: line.text, where: line.where } } : skill && anywhere.has(skill) ? { listedOnly: true } : {}),
    });
  }
  return out;
}
