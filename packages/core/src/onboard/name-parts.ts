/** "she/her", "(they/them)" beside a name: how to speak of the person, never part of what they are called. */
export const PRONOUNS = /[,|]?\s*[([]?\b((?:she|he|they|ze)\s?\/\s?(?:her|hers|him|his|them|theirs|they|she|he|hir)(?:\s?\/\s?\w+)?)\b[)\]]?/i;

/** "Torres, Maya" the way forms and letters say it. A city, a title or letters after a name have been read before this. */
export function firstNameFirst(name: string): string {
  const m = /^((?:(?:van|von|de|del|la|der|den|di|da|dos|le) ){0,3}\p{Lu}[\p{L}'’-]+), (\p{Lu}[\p{L}'’-]*[\p{Ll}'’-][\p{L}'’-]*(?: \p{Lu}\.?)?)$/u.exec(name);
  return m ? `${m[2]} ${m[1]}` : name;
}

const PARTICLE = /^(?:de|del|della|da|das|di|do|dos|du|la|las|los|le|van|von|der|den|ter|ten|bin|binti|ibn|al|el|st\.?|mac)$/i;
const SUFFIX = /^(?:jr|sr|ii|iii|iv)\.?,?$/i;

/**
 * A name in the parts a form asks for. A middle initial and a nickname belong in neither box: "Maya L. Torres" is no
 * "L. Torres". A whole word in the middle is given apart, since a middle name and a first of two last names look the same.
 */
export function namePartsOf(name: string): { first: string; middle: string; last: string } {
  // "Lei Li 李雷", "李雷 (Lei Li)": a form in English takes the name in its letters.
  const latin = /\p{Script=Latin}/u;
  const spelled = /\(([^)]*)\)/.exec(name)?.[1] ?? '';
  const outside = name.replace(/\([^)]*\)/g, ' ');
  const said = !latin.test(outside) && latin.test(spelled) ? spelled : latin.test(outside) ? outside.split(/\s+/).filter((w) => !/^[\p{Script=Han}\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}]+$/u.test(w)).join(' ') : outside;
  const [first = '', ...rest] = said
    .replace(PRONOUNS, '')
    .replace(/^Dr\.? (?=\S+ \S)/, '')
    .replace(/\s*["“”][^"“”]+["“”]\s*/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const words = rest.filter((w, i) => i === rest.length - 1 || !/^\p{Lu}\.?$/u.test(w));
  for (const [i, w] of words.entries()) words[i] = w.replace(/,$/, '');
  // The last name: its own word, a "Jr." after it, and the "de la" before it.
  let at = words.length - 1;
  if (at > 0 && SUFFIX.test(words[at]!)) at--;
  while (at > 0 && PARTICLE.test(words[at - 1]!)) at--;
  return { first, middle: words.slice(0, Math.max(at, 0)).join(' '), last: words.slice(Math.max(at, 0)).join(' ') };
}
