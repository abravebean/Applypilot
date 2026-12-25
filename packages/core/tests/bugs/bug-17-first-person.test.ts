import { expect, it } from 'vitest';
import { firstPerson } from '../../src/tailoring/said.ts';

it.each(['Test cases written for 3 apps', 'Test plans reviewed weekly', 'Test scripts kept up to date', 'Work orders closed on time', 'Design documents written for 2 teams', 'United Airlines ramp agent'])(
  'BUG-17: "%s" is not something "I" did',
  (line) => expect(firstPerson(line, true)).toBeNull(),
);
it.each(['Design pump housings', 'Test web apps in Chrome', 'Support 40 users', 'Schedule and tracked orders'])('BUG-17: "%s" still is', (line) => expect(firstPerson(line, true)).not.toBeNull());
