import type { Answer, FormField } from './questions.ts';

/**
 * Citizenship and "US person" questions. One in five application forms for testing jobs requires one, each worded its
 * own way, so an answer saved for one form never fits the next. Answered only when the person wrote their status in
 * setup (`us_status`); without it every such question stays theirs.
 */
export type UsStatus = 'citizen' | 'permanent_resident';

const US = String.raw`(?:u\.?\s?s\.?a?\.?|united states)`;
const rx = (source: string) => new RegExp(source, 'i');

/** Asks more than the status: another country, a past or second citizenship, a clearance, papers, or the right to work. */
const ASKS_MORE = rx(
  [
    String.raw`^\W*(?:[a-z]\.\s*)?if\b`,
    String.raw`\bdual\b|\bdual or multiple\b|\brenounc|\brelinquish|\bthird-country\b|\bany other country\b|\bin addition to\b`,
    String.raw`\b(?:following|which|other|certain|specific|any) countr(?:y|ies)\b|\bcitizens? of (?:any|a) country\b|\bcountr(?:y|ies) (?:where|you)\b`,
    String.raw`\b(?:obtain|maintain|eligible for) (?:and (?:obtain|maintain) )?(?:an? )?(?:${US} )?(?:\w+ ){0,3}clearance\b|\bprovide (?:the )?(?:\w+ )?documentation\b`,
    String.raw`\b(?:eligible|authori[sz]ed|authori[sz]ation) to work\b|\bhereby authori[sz]e\b|\bwho does not\b|\beligible to (?:obtain|receive)\b`,
  ].join('|'),
);
const NOT = /\bnot\b|\bnon-?citizen|\bnone\b|\bformer|\bsoon\b/i;
const CITIZEN = rx(String.raw`\b${US}[\s-]*citizen|\bcitizens?(?: or national)? of the ${US}`);
const RESIDENT = /\bpermanent residen|\bgreen ?card/i;
const PERSON = rx(String.raw`\b${US}["”']?[\s-]*["“']?persons?\b`);
const ASKS_THEM = /\b(?:are|do) you\b|\byou are\b|\bI am\b|\bplease (?:indicate|confirm|select)\b/i;

type Kind = 'citizen' | 'resident' | 'person' | 'not' | null;
/** What a choice says the person is. "I am a US citizen or permanent resident" says US person. */
function kindOf(option: string): Kind {
  if (NOT.test(option.replace(/\bnoncitizen (?:u\.?s\.? )?nationals?\b/gi, ''))) return CITIZEN.test(option) && !RESIDENT.test(option) ? 'not' : null;
  if (PERSON.test(option) || (CITIZEN.test(option) && RESIDENT.test(option))) return 'person';
  if (/\bonly\b/i.test(option)) return null; // "US citizen only" also says: of no other country
  return CITIZEN.test(option) ? 'citizen' : RESIDENT.test(option) ? 'resident' : null;
}

/** The answer to a question about US status, or null when it is about something else (or no status is on file). */
export function usStatusAnswer(f: FormField, status: UsStatus | undefined): Answer | null {
  const choices = f.type === 'select' || f.type === 'radio' || (f.type === 'checkbox' && f.group === true);
  if ((status !== 'citizen' && status !== 'permanent_resident') || !choices || ASKS_MORE.test(f.label)) return null;
  const key = 'us_status';
  const options = f.options ?? [];
  const pick = (kind: Kind) => {
    const fits = options.filter((o) => kindOf(o) === kind);
    return fits.length === 1 ? ({ kind: 'option', value: fits[0]!, key } as const) : null;
  };

  // A list of statuses. "Export Control Question: A / B / C" names none, and stays the person's.
  const kinds = new Set(options.map(kindOf));
  if (kinds.has('citizen') || kinds.has('resident') || kinds.has('person')) {
    if (options.length < 2) return null;
    return (status === 'citizen' ? pick('citizen') : (pick('resident') ?? (kinds.has('person') ? null : pick('not')))) ?? pick('person');
  }

  // Yes or No.
  const plain = (yes: boolean) => options.find((o) => (yes ? /^\s*yes\W*$/i : /^\s*no\W*$/i).test(o));
  if (options.length !== 2 || !plain(true) || !plain(false) || !ASKS_THEM.test(f.label)) return null;
  const answer = (yes: boolean): Answer => ({ kind: 'option', value: plain(yes)!, key });
  if (/\b(?:are you|you are|i am) (?:\w+ )?not\b|\bnon-?citizen\b(?! (?:u\.?s\.? )?national)/i.test(f.label)) return null;
  if (PERSON.test(f.label) || (CITIZEN.test(f.label) && RESIDENT.test(f.label))) return answer(true);
  if (
    !rx(
      String.raw`\b(?:are you|you are|i am) (?:currently |presently )?(?:an? )?${US} citizen\b(?!,? (?:or|and)\b)|\bdo you (?:currently )?(?:hold|have) ${US} citizenship\W*$`,
    ).test(f.label)
  )
    return null;
  return answer(status === 'citizen');
}
