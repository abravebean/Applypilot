import { describe, expect, it } from 'vitest';
import { decodeEntities, htmlToText } from '../src/discovery/normalize.ts';

describe('signs written as code', () => {
  it.each([
    ['Farm Caf&eacute; &middot; Se&Ntilde;or &uuml;ber gar&ccedil;on', 'Farm Café · SeÑor über garçon'],
    ['Great Place to Work&reg;, People Heroes&trade;', 'Great Place to Work®, People Heroes™'],
    ['Ranch Hand &rarr; Lead, 5&frac12; days &ge; 40 hours, met&colon; yes', 'Ranch Hand → Lead, 5½ days ≥ 40 hours, met: yes'],
    ['&#8217;&#x2019;&amp;&nbsp;', '’’& '],
  ])('%s', (from, to) => expect(decodeEntities(from)).toBe(to));
  it('leaves what is no code', () => {
    for (const t of ['AT&T; R&D;', '&constructor;', '&toString;', '&zacute', 'a & b; c']) expect(decodeEntities(t)).toBe(t);
  });
  it('reads them in a page', () => expect(htmlToText('<li>R&eacute;sum&eacute;</li><li>&bull; Tools</li>')).toBe('- Résumé\n- • Tools'));
});
