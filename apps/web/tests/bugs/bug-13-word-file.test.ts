import { expect, it } from 'vitest';
import { docxLines } from '../../src/docx.ts';
import { docx } from '../make-docx.ts';

it('BUG-13: a Word resume with an impossible character code still reads', async () => {
  const lines = await docxLines(docx('<w:p><w:r><w:t>Cook &#99999999; at Example Diner</w:t></w:r></w:p>'));
  expect(lines.map((l) => l.text).join(' ')).toContain('Example Diner');
});
