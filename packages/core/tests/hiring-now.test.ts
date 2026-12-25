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
  ])('not: %s', (text) => expect(hiringNow('Team Member', text)).toBe(false));
  it('reads the title', () => expect(hiringNow('Caregiver - Urgently Hiring', '')).toBe(true));
});
