/**
 * The "Fill" bookmark for phones, where no browser takes the extension: a bookmark whose address is a script. It
 * holds the form filler and the person's own answers, so pressing it on a company's form fills that form without
 * asking this site (or anyone) for anything. Made in the person's browser on /phone/; never sent anywhere.
 */
import type { BotConfig } from '@applypilot/core/config/types.ts';
import type { RememberedAnswers } from '@applypilot/core/apply/remembered.ts';

/** What the bookmark carries. Only what answering questions needs: no search rules or targets beyond the role. */
export interface PhoneData {
  v: 1;
  config: Pick<BotConfig, 'profile' | 'master' | 'answers'> & { targets: Pick<BotConfig['targets'], 'role_family'> };
  /** The answers typed on My answers, used for the same question only. */
  remembered: RememberedAnswers;
}

/** The name the filler's script reads its data from. */
export const DATA_NAME = '__AP_PHONE__';

/**
 * The bookmark's address. A browser reads it as a URL first: it drops line breaks and tabs and decodes "%", so
 * those, "#" and anything outside plain ASCII are written as %XX. The rest stays as it is, to keep it short.
 */
export function bookmarkFor(code: string, data: PhoneData): string {
  const json = JSON.stringify(data).replace(/</g, '\\u003c').replace(/\u2028|\u2029/g, (c) => `\\u${c.charCodeAt(0).toString(16)}`);
  const script = `void function(){var ${DATA_NAME}=${json};${code}\n}()`;
  return `javascript:${script.replace(/[%#\s]|[^\x21-\x7e]+/gu, (c) => encodeURIComponent(c))}`;
}
