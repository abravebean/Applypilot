import { describe, expect, it } from 'vitest';
import { hiringNow } from '../src/discovery/hiring-now.ts';

describe('jobs that say they want someone right away', () => {
  it.each(['Hiring Immediately! Weekly pay', 'We have an immediate opening for a cook.', 'Urgently Hiring!', 'Apply today and start immediately!', 'We have an immediate need for caregivers.', 'Start Date: ASAP', 'Looking to fill position ASAP.', 'Walk-in interviews every Thursday', '- All Shifts Available Immediately'])(
    '%s',
    (text) => expect(hiringNow('Team Member', text)).toBe(true),
  );
  it.each([
    'Report problems to your immediate supervisor.',
    'Notify the nurse immediately.',
    'Benefits start immediately.',
    'Your 401(k) match starts immediately.',
    'Review of applications will begin immediately and continue until the position is filled.',
    'Urgent care experience preferred.',
    'We are now hiring.',
    'Balance immediate hiring priorities with longer-term needs.',
    'Take messages or locate personnel if urgently needed.',
    'Sick leave hours available immediately after hire',
    'This is not an immediate opening.',
    "You will work with a team, meeting the women's immediate needs and offering a warm meal.",
    'Order parts based on immediate need or preventative maintenance.',
    'Failure to submit proof shall result in immediate employment termination.',
    'Screening of credentials will begin immediately.',
    '401k benefits. Available immediately upon hire.',
  ])('not: %s', (text) => expect(hiringNow('Team Member', text)).toBe(false));
  it('an immediate need for people counts', () => expect(['We have an immediate need for a Parts Person.', 'R+L has an urgent need to hire drivers.', 'IMMEDIATE NEED for Licensed Practical Nurses', 'Location: Reno, NV\nDuration: 6 months (Immediate Need)', 'We are in immediate need for a manager.', 'BAYADA has an immediate need for Home Health Aides to care for our clients.'].map((t) => hiringNow('Team Member', t))).toEqual([true, true, true, true, true, true]));
  it('reads the title', () => expect(hiringNow('Caregiver - Urgently Hiring', '')).toBe(true));
});
