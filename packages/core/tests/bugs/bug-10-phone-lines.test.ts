import { expect, it } from 'vitest';
import { parseResume, textLines } from '../../src/onboard/parse-resume.ts';

const phone = (top: string) => parseResume(textLines(`Sam Lee\n${top}\nsam@example.com\n\nExperience\nCook, Example Diner\n2020 - 2022\n- Cooked for 80 guests a night\n`)).master.contact.phone;

it.each([
  ['+1 503-555-0161\n97201 Portland, OR', '+1 503-555-0161'],
  ['+1 503-555-0161\n2019 to now', '+1 503-555-0161'],
  ['+44 20 7946 0958\n10 years in kitchens', '+44 20 7946 0958'],
  ['+44 (20) 7946-0958', '+44 (20) 7946-0958'],
])('BUG-10: the phone ends with its line (%j)', (top, want) => expect(phone(top)).toBe(want));
