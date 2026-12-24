import { describe, expect, it } from 'vitest';
import { findTypos, isProse, putRight, type Speller } from '../src/apply/spelling.ts';

/** A small word list standing in for the extension's dictionary. */
const WORDS = new Set(
  `i a an the and to of in is for with my have had that was at on as it this be am are years year worked work working experience experienced manage managed management team teams patients patient care nurse customers customer service
   responsible responsibilities schedule scheduled environment opportunity receive received separate definitely believe because their there which until successful professional knowledge maintenance colleague colleagues
   communication telemetry unit hospital training color organize organized center judgment program license night nights shifts shift two three led lead built testing software quality analyst very good strong skills also not do
   a lot as well interested position your about me great fast learner available weekends yes no can could would will from by or but when where who how what all any more most other some such than too so up out over
   calendar accommodate occurred referred committed weird truly writing tomorrow paid achieve achieved don't doesn't can't i'm i've didn't detailed deliver delivered delivering reports report weekly daily`.split(/\s+/),
);
const near = (a: string, b: string) => {
  if (Math.abs(a.length - b.length) > 2) return 9;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0]![j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length]![b.length]!;
};
const speller: Speller = {
  correct: (w) => WORDS.has(w) || WORDS.has(w.toLowerCase()),
  suggest: (w) => [...WORDS].filter((k) => near(w, k) <= 2).sort((x, y) => near(w, x) - near(w, y)),
};
const typos = (text: string, known?: (w: string) => boolean) => findTypos(text, speller, known).map((t) => `${t.word}>${t.fix}`);

describe('spelling mistakes in a written answer', () => {
  it('finds common slips and a word one letter off', () => {
    expect(typos('I recieved teh schedule and managed a team of three nurses for two yeers.')).toEqual(['recieved>received', 'teh>the', 'yeers>years']);
    expect(typos('I am responsable for patient care and comunication with the team at the hospital.')).toEqual(['responsable>responsible', 'comunication>communication']);
    expect(typos('I worked in a fast enviroment and have strong managment skills.')).toEqual(['enviroment>environment', 'managment>management']);
    expect(typos('I have a strong knowlegde of telemetry and patient care at the hospital.')).toEqual(['knowlegde>knowledge']);
  });

  it('keeps the capital, and fixes a lone "i" and a word typed twice', () => {
    expect(typos('Becuase i worked nights, i’m available. I have the the experience.')).toEqual(['Becuase>Because', 'i>I', 'i’m>I’m', 'the the>the']);
    expect(putRight('Becuase i worked nights, i’m available. I have the the experience, i.e. two years.', findTypos('Becuase i worked nights, i’m available. I have the the experience.', speller))).toBe(
      'Because I worked nights, I’m available. I have the experience, i.e. two years.',
    );
  });

  it('leaves names, tools, short forms, addresses and numbers alone', () => {
    expect(typos('I worked at Kaiser Permanente with Epic, Pyxis and Kubernetes for two years as an RN in the ICU.')).toEqual([]);
    expect(typos('My work is at github.com/mlopez and maria.lopez@example.com, see node.js and C# and co-led a team.')).toEqual([]);
    expect(typos('I led the PostgreSQL and iOS work, and McKesson was the customer for the team.')).toEqual([]);
  });

  it('takes British spellings, and words the resume or the job uses', () => {
    expect(typos('I organised the programme at the centre and used my judgement in colour testing for the team.')).toEqual([]);
    expect(typos('I managed the telemetri unit at the hospital for two years.')).toEqual(['telemetri>telemetry']);
    expect(typos('I managed the telemetri unit at the hospital for two years.', (w) => w === 'telemetri')).toEqual([]);
    expect(typos('I scheduled and reporter the shifts, and was a strong shifter and trainingly good.')).toEqual([]);
    expect(typos('I have experience with the trainings and onboarding of the team.', (w) => w === 'onboarding')).toEqual([]);
  });

  it('says nothing about another language, and stops at five', () => {
    expect(typos('Tengo tres años de experiencia como enfermera en un hospital grande de la ciudad.')).toEqual([]);
    expect(findTypos('I recieve teh seperate calender untill tommorow becuase of managment in the enviroment of the team and the hospital and the unit and the patients and the work.', speller)).toHaveLength(5);
  });

  it('changes only whole words when putting them right', () => {
    expect(putRight('teh other and tehran', [{ word: 'teh', fix: 'the' }])).toBe('the other and tehran');
    expect(putRight('cost is $1 for teh team', [{ word: 'teh', fix: '$1' }])).toBe('cost is $1 for $1 team');
  });

  it('checks written answers only, not names, places or lists', () => {
    expect(isProse({ type: 'textarea', label: 'Why do you want this job?' }, 'I like teh work')).toBe(true);
    expect(isProse({ type: 'text', label: 'Have you worked nights?' }, 'Yes, two years')).toBe(true);
    expect(isProse({ type: 'text', label: 'Company name' }, 'Brigid Medical Center')).toBe(false);
    expect(isProse({ type: 'text', label: 'City' }, 'Fort Collins')).toBe(false);
    expect(isProse({ type: 'text', label: 'First Name' }, 'Maria')).toBe(false);
    expect(isProse({ type: 'select', label: 'Why?' }, 'Some long option text')).toBe(false);
    expect(isProse({ type: 'text', label: 'Why?', combobox: true }, 'Some long option')).toBe(false);
  });
});
