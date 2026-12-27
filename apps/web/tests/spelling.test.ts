import { describe, expect, it } from 'vitest';
import { learnWords, respell, slips } from '../src/spelling.ts';

const seen = new Map<string, number>();
for (const [title, n] of [['Software Engineer', 900], ['Registered Nurse', 700], ['Receptionist', 80], ['Warehouse Associate', 300], ['Account Manager', 400], ['Accountant', 90], ['Nurce Manager', 1], ['Welder', 40], ['Elder Care Aide', 60]] as const) for (let i = 0; i < n; i++) learnWords(seen, title);

describe('a search with slips in it', () => {
  it('is put right with words the listed titles use', () => {
    for (const [typed, meant] of [['softwear enginer', 'software engineer'], ['regsitered nurse', 'registered nurse'], ['recieptionist', 'receptionist'], ['Warehose', 'warehouse'], ['acountant', 'accountant'], ['nurce', 'nurse']] as const) expect(respell(typed, seen), typed).toBe(meant);
  });
  it('is left alone when its words are known, short, numbers, or like nothing listed', () => {
    for (const q of ['software engineer', 'rn', 'rm icu', 'zzzzzzz', 'c++', '401k', '', '日本語', 'elder']) expect(respell(q, seen), q).toBeNull();
  });
  it('a slip many titles share is still one, and a word with a common neighbour or another form is not', () => {
    const list = new Map([['customer', 5000], ['costume', 14], ['costumes', 7], ['costumer', 12], ['costumers', 8], ['practitioner', 5000], ['practioner', 7], ['managers', 20], ['manager', 9000], ['nurse', 9000], ['purse', 6], ['service', 9000], ['trainers', 40], ['trainer', 900], ['engineering', 100], ['engineer', 9000]]);
    expect(respell('costumer service', list)).toBe('customer service');
    list.set('costumer', 1); // too rare to be known: the nearest word is "costume"
    expect(respell('costumer service', list)).toBe('customer service');
    expect(respell('nurse practioner', list)).toBe('nurse practitioner');
    for (const q of ['managers', 'purse', 'trainers', 'engineering']) expect(respell(q, list), q).toBeNull();
  });
  it('keeps the words it can’t place', () => expect(respell('xyzzyx enginer', seen)).toBe('xyzzyx engineer'));
  it('counts slips: a swap is one', () => {
    expect([slips('nurse', 'nurse', 2), slips('nruse', 'nurse', 2), slips('nurse', 'nurses', 2), slips('nurse', 'warehouse', 2)]).toEqual([0, 1, 1, 3]);
  });
});
