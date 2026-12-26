import { describe, expect, it } from 'vitest';
import { parseResume, textLines } from '../src/onboard/parse-resume.ts';

const skills = (text: string) =>
  parseResume(textLines(`Maya Example\nReno, NV | 775-555-0142 | maya@example.com\n\nEXPERIENCE\nServer, Corner Grill, Mesa, AZ\nMay 2018 – Present\n• Served 12 tables a night\n\nSKILLS\n${text}`)).master.skills.flatMap((s) => s.items);

describe('a skills section with sentences in it', () => {
  it('a sentence stays whole and never runs into the next line', () => {
    expect(skills('Excellent communication skills, both written and verbal, with customers and coworkers.\nKnife skills, grill, fryer')).toEqual([
      'Excellent communication skills, both written and verbal, with customers and coworkers', 'Knife skills', 'grill', 'fryer',
    ]);
    expect(skills('I am good with people, organized and always on time.\nI know Excel, Word and QuickBooks.')).toEqual(['I am good with people, organized and always on time', 'I know Excel, Word and QuickBooks']);
    expect(skills('Communication skills, both written and verbal, typing, filing')).toEqual(['Communication skills, both written and verbal', 'typing', 'filing']);
  });

  it('a list is still split, over two lines too, and "etc." is no skill', () => {
    expect(skills('Customer service, cash handling, food safety, inventory,\nscheduling, and team training.')).toEqual(['Customer service', 'cash handling', 'food safety', 'inventory', 'scheduling', 'team training']);
    expect(skills('Excel, Word, etc.\nFiling, POS')).toEqual(['Excel', 'Word', 'Filing', 'POS']);
  });
});
