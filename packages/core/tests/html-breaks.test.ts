import { describe, expect, it } from 'vitest';
import { htmlToText } from '../src/discovery/normalize.ts';

describe('a posting’s lines break where a browser breaks them', () => {
  it.each([
    ['a line break with something in its tag', '<p>Type: Per Diem<br data-start="27" data-end="30"><strong data-start="30">Pay: </strong>$60</p>', 'Type: Per Diem\nPay: $60'],
    ['a paragraph that starts right after text', '<strong>Location: Carver County</strong><p><strong>Pay Rate:</strong> $20</p>', 'Location: Carver County\nPay Rate: $20'],
    ['a heading that starts right after text', 'Frequent use of stairs<h4>Benefits:</h4><ul><li>401(k)</li><strong>Schedule:</strong> days</ul>', 'Frequent use of stairs\nBenefits:\n\n- 401(k)\nSchedule: days'],
    ['cells that each start with a label', '<tr><td>Title:&nbsp; School Nurse</td> <td><b>Reports To:&nbsp;</b>Principal</td></tr><tr><td>Monday</td><td>8:00 - 5:00</td></tr>', 'Title: School Nurse\nReports To: Principal\nMonday 8:00 - 5:00'],
    ['Paylocity’s own lines', '<align-center><strong>Senior Technician</strong></align-center><align-center><strong>Location: Raleigh</strong></align-center><p>Join us.</p>', 'Senior Technician\nLocation: Raleigh\nJoin us.'],
    ['cells of a table', '<table><tr><td><b>Title:</b></td><td>Mechanic</td></tr><tr><td>Department:</td><td>Shop</td></tr></table>', 'Title: Mechanic\nDepartment: Shop'],
  ])('%s', (_, html, text) => expect(htmlToText(html)).toBe(text));

  it.each([
    ['paragraphs one after the other', '<div><p>One.</p><p>Two.</p></div>', 'One.\nTwo.\n'.trim()],
    ['a paragraph inside a bullet', '<ul><li><p>Lift 50 lbs</p></li><li><div>Drive</div></li></ul>', '- Lift 50 lbs\n\n- Drive'],
    ['a tag in the middle of a word', 'Life<span>guard</span> and <b>C</b>ook', 'Lifeguard and Cook'],
  ])('and nowhere else: %s', (_, html, text) => expect(htmlToText(html)).toBe(text));
});
