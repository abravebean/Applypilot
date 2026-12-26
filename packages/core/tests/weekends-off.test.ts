import { describe, expect, it } from 'vitest';
import { weekendsOff } from '../src/discovery/weekends-off.ts';

describe('jobs that leave the weekend free', () => {
  it.each([
    'Schedule: Monday - Friday 8:00am - 5:00pm',
    'M-F, 8 to 5',
    'Hours: Mon-Fri 6am-2:30pm',
    'No weekends!',
    'No nights, weekends, or holidays',
    'Weekends off and paid holidays',
    'Monday through Friday, no weekends',
  ])('%s', (line) => expect(weekendsOff('Clerk', `About the job\n${line}\nApply today.`)).toBe(true));

  it.each([
    'Monday through Friday with occasional Saturdays',
    'Monday to Friday. Weekends as needed.',
    'Must be able to work weekends',
    'Our store is open Monday - Friday',
    'Call our recruiters Monday - Friday 8-5',
    'Every other weekend off',
    'No weekend differential',
    'Tuesday to Saturday',
  ])('not %s', (line) => expect(weekendsOff('Clerk', `About the job\n${line}\nApply today.`)).toBe(false));

  it('a Saturday anywhere in the posting settles it', () => {
    expect(weekendsOff('Clerk', 'Monday - Friday 8-5\nRotating Saturdays 9-1')).toBe(false);
  });
});
