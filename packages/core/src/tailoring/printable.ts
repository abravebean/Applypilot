/** Letters the PDF's built-in font has no shape for, and that don't come apart into a plain letter and an accent. */
const PLAIN: Record<string, string> = { ł: 'l', Ł: 'L', đ: 'd', Đ: 'D', ı: 'i', ħ: 'h', Ħ: 'H', ŧ: 't', Ŧ: 'T', ŋ: 'n', Ŋ: 'N', ə: 'e', Ə: 'E', ĸ: 'k', 'ʼ': "'", 'ʻ': "'" };
/** What Windows-1252 (the built-in fonts' letters) has beyond Latin-1. */
const ALSO = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ';

/** The closest plain letters for one character, or '' when there are none (Cyrillic, Chinese). */
export const plainLetter = (ch: string): string => PLAIN[ch] ?? ch.normalize('NFKD').replace(/[^\x20-\x7e]/g, '');

/** A name in plain letters and digits only, for a file name. */
export const plainWords = (s: string): string => [...s.normalize('NFC')].map(plainLetter).join('').replace(/[^A-Za-z0-9 ]/g, '').trim();

export const NAME_LETTERS = 'Your name has letters this PDF can’t print. Write it in Latin letters on your resume';
/** Every letter of the name prints on a resume, as itself or as its plain letter. */
export const canPrint = (name: string): boolean => [...name.normalize('NFC')].every((ch) => /[\s\x20-\x7e\u00a0-\u00ff\u200b]/.test(ch) || ALSO.includes(ch) || plainLetter(ch) !== '');
