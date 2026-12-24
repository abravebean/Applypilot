/** The phone's Fill bookmark: its address and the setup it is made from. */
import { describe, expect, it } from 'vitest';
import { bookmarkFor, DATA_NAME } from '../src/phone/link.ts';
import { fromResume, missing, phoneData, readPhoneSetup } from '../src/phone/setup.ts';

const setup = readPhoneSetup({ first: 'Maria', last: 'Lopez', email: 'maria@example.com', phone: '214-555-0100', city: 'Dallas', state: 'tx', authorized: true, sponsorship: false });

describe('bookmark address', () => {
  it('survives being read as a URL: no line breaks, tabs, "#" or bare "%", and the script comes back whole', () => {
    const code = 'const a = `50% of\n\t#1 “jobs”`;\nwindow.out = a + ' + DATA_NAME + '.v;';
    const link = bookmarkFor(code, phoneData(setup, undefined, []));
    expect(link.startsWith('javascript:void')).toBe(true);
    expect(link).not.toMatch(/[\s#]|[^\x21-\x7e]|%(?![0-9A-F]{2})/);
    const win: { out?: string } = {};
    new Function('window', decodeURIComponent(link.slice('javascript:'.length)))(win);
    expect(win.out).toBe('50% of\n\t#1 “jobs”1');
  });

  it('text in an answer can’t end the script', () => {
    const data = phoneData({ ...setup, city: '</script><script>alert(1)//' }, undefined, [{ q: 'Do you have a car?', a: 'Yes\u2028"; window.pwned = 1; "' }]);
    const win: { pwned?: number; got?: unknown } = {};
    new Function('window', decodeURIComponent(bookmarkFor(`window.got = ${DATA_NAME}`, data).slice('javascript:'.length)))(win);
    expect(win.pwned).toBeUndefined();
    expect(win.got).toEqual(data);
  });
});

describe('setup', () => {
  it('guesses name and city from the resume and keeps what was typed', () => {
    const empty = readPhoneSetup(null);
    const guess = fromResume({ name: 'Maria Elena Lopez', location: 'Dallas, TX 75201', phone: '214-555-0100', email: 'maria@example.com' }, empty);
    expect(guess).toMatchObject({ first: 'Maria Elena', last: 'Lopez', city: 'Dallas', state: 'TX', authorized: null });
    expect(fromResume({ name: 'Other Name', location: 'Reno, NV', phone: '1', email: 'x@example.com' }, setup)).toEqual(setup);
  });

  it('says what is missing, and never treats an unanswered question as No', () => {
    expect(missing(setup)).toEqual([]);
    expect(missing(readPhoneSetup({ first: 'Maria', state: 'Texas' }))).toEqual(['last name', 'email', 'phone', 'city', 'whether you can work in the US', 'whether you need sponsorship']);
    expect(missing({ ...setup, state: 'T' })).toEqual(['state (two letters)']);
  });

  it('carries only what answering needs, and saved answers that may be reused', () => {
    const data = phoneData(setup, undefined, [{ q: 'Do you have a car?', a: 'Yes' }, { q: 'Social security number', a: '078-05-1120' }]);
    expect(Object.keys(data.config).sort()).toEqual(['answers', 'master', 'profile', 'targets']);
    expect(Object.keys(data.config.targets)).toEqual(['role_family']);
    expect(Object.values(data.remembered).map((r) => r.label)).toEqual(['Do you have a car?']);
    expect(JSON.stringify(data)).not.toContain('078-05-1120');
  });
});
