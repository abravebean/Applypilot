import { describe, expect, it } from 'vitest';
import { parseResume, textLines } from '@applypilot/core/onboard/parse-resume.ts';
import { profileFromDraft, skillSources } from '../src/match.ts';
import { wantedTitles, withoutWishes } from '../src/wanted.ts';

describe('the job a summary asks for', () => {
  it.each([
    ['Former teacher moving into project coordination. Google Project Management certificate.', ['Project Coordinator']],
    ['Navy veteran looking for logistics work.', ['Logistics']],
    ['Seeking a medical assistant position in a busy clinic.', ['Medical Assistant']],
    ['To obtain a full-time position as a registered nurse at a hospital', ['Registered Nurse']],
    ['Recent graduate seeking an entry-level software engineering role', ['Software Engineer']],
    ['Career changer transitioning to UX design', ['UX Designer']],
    ['Looking to move from teaching into project coordination.', ['Project Coordinator']],
    ['Cook hoping to switch careers from food service to truck driving.', ['Truck Driver']],
    ['Seeking customer service or receptionist work', ['Customer Service', 'Receptionist']],
  ])('%s', (summary, titles) => expect(wantedTitles(summary)).toEqual(titles));

  it.each([
    'Organized administrative assistant with six years in law and health care offices.',
    'Looking for a challenging position where I can use my skills',
    'Seeking an opportunity to grow with a dynamic company',
    'Pursuing a degree in nursing',
    'Pursuing a Bachelor of Science in Accounting',
    'Results-driven leader seeking to improve sales',
    'Seeking employment in the medical field',
    'Experienced cook seeking a new position',
    'Looking for remote work',
  ])('names no job: %s', (summary) => expect(wantedTitles(summary)).toEqual([]));

  it('a wish is not a skill the person has, and what they say they know stays', () => {
    expect(withoutWishes('Cashier looking for warehouse work.')).toBe('Cashier work.');
    expect(withoutWishes('Seeking a data analyst role where I can use SQL and Python.')).toBe('role where I can use SQL and Python.');
    expect(withoutWishes('Line cook with six years on the grill.')).toBe('Line cook with six years on the grill.');
    const d = parseResume(textLines('Meg Fox\nmeg@example.com\n\nSUMMARY\nBilingual cashier looking for warehouse work.\n\nEXPERIENCE\nCashier, Fresh Mart, Dallas, TX\nJan 2023 - Present\n- Handle cash for 200 customers a day\n\nCERTIFICATIONS\nForklift Certified\n\nSKILLS\nCash handling'));
    expect(profileFromDraft(d).skills).not.toContain('warehouse');
    expect(profileFromDraft(d).skills).toEqual(expect.arrayContaining(['bilingual', 'forklift certification', 'cash handling']));
    // Said in the summary or as a certificate: on the resume, not "Added by you".
    expect(skillSources(d.master).get('forklift certification')).toEqual(new Set(['rest']));
  });

  it('leads the titles a resume is matched by, before the ones held', () => {
    const d = parseResume(textLines('Meg Fox\nmeg@example.com\n\nSUMMARY\nFormer teacher moving into project coordination.\n\nEXPERIENCE\nMiddle School Teacher, Wake Schools, Raleigh, NC\nAug 2015 - Jun 2026\n- Planned lessons for 120 students\n\nSKILLS\nAsana, scheduling'));
    expect(profileFromDraft(d).titles).toEqual(['Project Coordinator', 'Middle School Teacher']);
    // The work being left starts turned off; the person can turn it back on.
    expect(profileFromDraft(d).skip).toEqual(['Middle School Teacher']);
  });

  it('keeps the titles held on when what they want is the same line of work, or nothing is asked for', () => {
    const at = (summary: string) => profileFromDraft(parseResume(textLines(`Meg Fox\nmeg@example.com\n\nSUMMARY\n${summary}\n\nEXPERIENCE\nCashier, Fresh Mart, Dallas, TX\nJan 2023 - Present\n- Handle cash`)));
    expect(at('Seeking a barista position.')).toMatchObject({ titles: ['Barista', 'Cashier'] });
    expect(at('Seeking a barista position.').skip).toBeUndefined();
    expect(at('Friendly cashier with three years at busy stores.').skip).toBeUndefined();
  });
});

describe('titles matched as English postings name them', () => {
  const at = (text: string) => profileFromDraft(parseResume(textLines(text)));
  it('a job held in Spanish', () => {
    const p = at('Rosa Méndez\nrosa@example.com\n\nExperiencia\nCajera, Tienda Ejemplo, Houston, TX\nenero 2021 - presente\n- Atendí a 150 clientes al día\n\nHabilidades\nServicio al cliente, bilingüe');
    expect(p.titles).toEqual(['Cashier']);
    expect(p.skills).toEqual(expect.arrayContaining(['bilingual', 'customer service']));
  });
  it('a nurse just out of school, who worked as an aide', () => {
    const nurse = (name: string, titles: string) => at(`${name}\njoy@example.com\n\nEXPERIENCE\n${titles}, Example Hospital, Phoenix, AZ\nMay 2023 - May 2026\n- Cared for 12 residents a shift`).titles;
    expect(nurse('Joy Park, BSN, RN', 'Nursing Assistant')).toEqual(['Registered Nurse', 'Nursing Assistant']);
    expect(nurse('Joy Park, RN', 'Staff Nurse')).toEqual(['Staff Nurse']);
    expect(nurse('Joy Park, CNA', 'Nursing Assistant')).toEqual(['Nursing Assistant']);
  });
});
