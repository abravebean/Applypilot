import { describe, expect, it } from 'vitest';
import { parseResume, textLines } from '@applypilot/core/onboard/parse-resume.ts';
import { profileFromDraft } from '../src/match.ts';
import { wantedTitles } from '../src/wanted.ts';

describe('the job a summary asks for', () => {
  it.each([
    ['Former teacher moving into project coordination. Google Project Management certificate.', ['Project Coordinator']],
    ['Navy veteran looking for logistics work.', ['Logistics']],
    ['Seeking a medical assistant position in a busy clinic.', ['Medical Assistant']],
    ['To obtain a full-time position as a registered nurse at a hospital', ['Registered Nurse']],
    ['Recent graduate seeking an entry-level software engineering role', ['Software Engineer']],
    ['Career changer transitioning to UX design', ['UX Designer']],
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

  it('leads the titles a resume is matched by, before the ones held', () => {
    const d = parseResume(textLines('Meg Fox\nmeg@example.com\n\nSUMMARY\nFormer teacher moving into project coordination.\n\nEXPERIENCE\nMiddle School Teacher, Wake Schools, Raleigh, NC\nAug 2015 - Jun 2026\n- Planned lessons for 120 students\n\nSKILLS\nAsana, scheduling'));
    expect(profileFromDraft(d).titles).toEqual(['Project Coordinator', 'Middle School Teacher']);
  });
});
