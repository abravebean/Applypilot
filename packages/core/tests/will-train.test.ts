import { describe, expect, it } from 'vitest';
import { willTrain } from '../src/discovery/will-train.ts';

const read = (title: string, text: string, yearsMin: number | null = null, degree = false) => willTrain(title, text, { yearsMin, degree });

describe('jobs whose employer says it teaches the work', () => {
  it.each([
    ['Server', 'If you are inexperienced but dedicated, we will train.'],
    ['Laundry Worker', '- Laundry experience preferred, willing to train.'],
    ['Pizza Maker', "Experience is a plus, but not required, we'll train the right candidate!"],
    ['Caregiver', '- Paid training'],
    ['Behavior Technician', 'Experience: none needed, paid training included'],
    ['Housekeeper', '- Will provide on-the-job training. Training provided.'],
    ["Teacher's Assistant", 'We are willing to train the right person!'],
    ['CNA Trainee', 'We provide paid training.'],
    ['Lube Technician', '- Paid Training'],
  ])('%s: %s', (title, text) => expect(read(title, text)).toBe(true));

  it.each([
    // The person does the training, or already did.
    ['Team Member', 'You will train new hires on the register.'],
    ['Shift Worker', 'Must be willing to train others.'],
    ['Cell Operator', "Three (3) months' on-the-job training to fulfill the introductory period"],
    // Work learned before, whatever training comes with it.
    ['Registered Nurse', '- Paid training'],
    ['Senior Analyst', 'We will train you on our tools.'],
    ['Automotive Technician', '- Paid training and professional development'],
    ['Office Clerk', 'Proven office experience. Paid training.'],
    ['Cashier', 'We offer great benefits.'],
  ])('not %s: %s', (title, text) => expect(read(title, text)).toBe(false));

  it('needs a job a beginner can take', () => {
    expect(read('Press Operator', 'We will train you.', 3)).toBe(false);
    expect(read('Lab Assistant', 'We will train you.', null, true)).toBe(false);
  });
});
