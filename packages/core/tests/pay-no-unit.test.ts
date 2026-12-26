import { describe, expect, it } from 'vitest';
import { parsePay, payEdge } from '../src/discovery/pay.ts';

const pay = (t: string) => {
  const p = parsePay(t);
  return p ? `${p.min}-${p.max}/${p.period}` : '';
};

describe('hourly pay written without "per hour"', () => {
  it.each([
    ['Pay Range $20—$24 USD', '20-24/hour'],
    ['Pay Range $47—$60 USD', '47-60/hour'], // Greenhouse's own field holds full amounts
    ['Pay: $27.70 Shift: Monday - Friday', '27.7-27.7/hour'],
    ['The target base range for this position is $38.46- $44.23 and is part of total rewards', '38.46-44.23/hour'],
    ['Compensation: $25 - $35', '25-35/hour'],
    // "HR" on the next line is human resources.
    ['Pay Range: $65,000 - $120,000\nHR Division: Sales', '65000-120000/year'],
    ['Hourly Rate: $75.00 - $95.00', '75-95/hour'],
    ['This is a non-exempt role. Salary range: $50 - $60', '50-60/hour'],
    // A unit that used to be missed.
    ['Starting pay $25+/hr, based on experience', '25-25/hour'],
    ['Compensation range is $80 - $100 Per hr', '80-100/hour'],
    ['Pay rate: $17.00-$18.00/per hour', '17-18/hour'],
    ['Pay Range: $36 - $39.60 (hourly)', '36-39.6/hour'],
    // The word "starts" and a label of the employer's own.
    ['Weekends and holidays\nPay Starts At: $15.60', '15.6-15.6/hour'],
    ['Required Equivalency\nStarting At: $21.34\nSalaries are determined by', '21.34-21.34/hour'],
    ['Pay rate begins at $21.26 and tops out at $25.82', '21.26-25.82/hour'],
    ['Pay Transparency: $26.52', '26.52-26.52/hour'],
    ['Comp range is $19-$29 based on experience', '19-29/hour'],
    ['The expected base pay range for this on-site position is $21.75. This range represents', '21.75-21.75/hour'],
    ['The current starting hourly rate for this position is $34.84 per the Unit 6 contract.', '34.84-34.84/hour'],
    ['The base pay range for this role is $24 Min - $35 Max per hour.', '24-35/hour'],
    ['The salary range for this position ___$17.38____ - ___$27.63____.', '17.38-27.63/hour'],
    // Salaries with a space, a dot or a slip where the comma goes.
    ['Required Equivalency\nStarting At: $53,610.04\nSalaries are determined by', '53610.04-53610.04/year'],
    ['Compensation $40 000 - $45 000 base salary', '40000-45000/year'],
    ['The base salary compensation range being offered for this role is $60,000.00 - $75, 000.00 USD annually.', '60000-75000/year'],
    ['Full-Time Salary Range: $174.000 to $225.000', '174000-225000/year'],
    // An amount with its unit always wins over one without.
    ['Pay Range $20—$24 USD. Salary: $50,000 - $60,000 per year', '50000-60000/year'],
  ])('%s → %s', (text, want) => expect(pay(text)).toBe(want));

  it.each([
    'Salary range: $55 - $65', // thousands or hours: can't be known
    'Base salary range: $175-$230',
    'All In range of $150-$190 which includes base salary',
    'The starting rate for this position begins at $84.610.03 annually', // a slip nobody can put right
    'Annual Salary: $1—$2 USD',
    'Pay: $40 per visit',
    'Pay range: $40-$45 per member visit',
    'Pay: $30 Per Batch delivery',
    'Compensation: $30 per 60 min session',
    'Compensation $47 one-time',
    'Compensation: $25 gift card',
    'our annualized revenue run rate of $30M',
    'patients pay $15 out of pocket',
    'Shift differential pay: $12',
    'Salary: $20.12 - $22.50 per year',
    'The pay is $23.00 CAD',
  ])('not read: %s', (text) => expect(pay(text)).toBe(''));
});

describe('pay with a slip or an unusual unit', () => {
  it.each([
    ['Compensation: $40.00-$55.00', '40-55/hour'], // cents are never written on a salary in thousands
    ['Compensation ranges from $23 p/h to $ 25 p/h depending on experience', '23-25/hour'],
    ['Our Warehouse Associates earn pay of $18.50 p/hour', '18.5-18.5/hour'],
    ['Pay range: $70/-hr to $80/-hr on W2', '70-80/hour'],
    ['Salary: $41.02/USD/hourly', '41.02-41.02/hour'],
    ['Pay Scale: $33.50 - $49.50 per [hour]', '33.5-49.5/hour'],
    ['Pay: Starting at $22.76 + (Based on experience)', '22.76-22.76/hour'],
    ['Compensation: $13 per base + tips', '13-13/hour'],
    ['We pay $17 - $19 per base + tips', '17-19/hour'],
    ['Compensation: $9.00 per hour', '9-9/hour'],
    ['Compensation: $85,000 - $95,000 DOQ/DOE', '85000-95000/year'],
    ['The salary range is $70,000 - $110,000 USD/CAD', '70000-110000/year'],
    ['Compensation: $50,000 - $60,000 per other', '50000-60000/year'],
    ['Compensation: $71, 106–$78,488 annually', '71106-78488/year'],
    ['The salary range is $121, 000 - $150, 000', '121000-150000/year'],
    ['Pay Range: $98.000 – $140,000 per year', '98000-140000/year'],
  ])('%s', (text, want) => expect(pay(text)).toBe(want));

  it.each([
    'An additional $8.00 per hour is paid on weekends',
    'Shift differential pay of $8.00 per hour',
    'Servers earn a wage of $2.13 per hour plus tips',
    'Compensation: $141.44 - $141.45 per other',
    'Compensation: $800 - $1,500 per base + commission',
    'Salary range: $160,00 to $200,000',
  ])('not read: %s', (text) => expect(pay(text)).toBe(''));
});

describe('the line that names the pay, read by itself', () => {
  const pay = (line: string, above = '', below = '') => { const p = parsePay(`Nurse\n${above}\n${line}\n${below}`); return p ? `${p.min}-${p.max}/${p.period}` : ''; };
  it.each([
    ['Payrate: $27.16', '27.16-27.16/hour'],
    ['Compensation: From $27.04', '27.04-27.04/hour'],
    ['Salary: $80,000 - $85,000/USD/Annually', '80000-85000/year'],
    ['Salary Range: $85,000-$100,000/K', '85000-100000/year'],
    ['*Salary Range (If required by law): Starting at $18.68, depending on experience.', '18.68-18.68/hour'],
    ['Rate: $18-$23, depending on experience', '18-23/hour'],
    ['Compensation: $27 - $32 per other', '27-32/hour'],
    ['Pay Range: $32.93 $60.00', '32.93-60/hour'],
    // Its own unit stands, and an amount that may be thousands or a visit's pay stays out.
    ['Compensation: $36 - $40 per year', ''], ['Compensation: $60 - $70 per other', ''], ['Salary: $40.00 - $45.00 per patient', ''], ['Pay: $30 Per Batch delivery', ''], ['Pay Scale: $0.00 - $0.00 per [frequency]', ''],
  ])('%s', (line, said) => expect(pay(line)).toBe(said));
  it('is not thrown off by the lines around it', () => {
    expect(pay('Starting Pay: $92,000/yr', 'Sign-on bonus offered')).toBe('92000-92000/year');
    expect(pay('Pay: $22', '', 'Work each weekend')).toBe('22-22/hour');
  });
  it('is left alone under another country', () => expect(pay('Salary Range: $85,000-$100,000/K', 'Canada')).toBe(''));
  it('"From" is the least', () => expect(payEdge('Compensation: From $27.04', { min: 27.04, max: 27.04 })).toBe('least'));
});

describe('more ways of writing an hour’s pay', () => {
  it.each([
    ['Pay: Starting at $35.39 plus a shift differential if working the 7-p-7a shift', 'hour', 35.39, 35.39], ['Pay: Start at $21.00 depends on experience', 'hour', 21, 21], ['Pay: $36.30 ++ per hour, depending on experience', 'hour', 36.3, 36.3],
    ['Pay: $20-27 salary/per hour, depending on experience', 'hour', 20, 27], ['Pay Range: Min $25.67 l Max $25.67', 'hour', 25.67, 25.67], ['Salary: $73,268.14-$115,000,00', 'year', 73268.14, 115000],
  ])('%s', (line, period, min, max) => expect(parsePay(`About us\n${line}\nWhat you do`)).toMatchObject({ period, min, max }));
});
