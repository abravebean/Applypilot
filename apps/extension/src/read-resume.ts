import { pdfLines, textLines, type ResumeLine } from '@applypilot/core/onboard/parse-resume.ts';
import { docxLines } from '@applypilot/web/src/docx.ts';

/** The lines of a resume the person chose: PDF, Word (.docx) or plain text. Read here, in the browser. */
export async function resumeFileLines(file: File): Promise<ResumeLine[]> {
  if (file.size > 5_000_000) throw new Error('That file is over 5 MB.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const starts = (s: string) => new TextDecoder('latin1').decode(bytes.subarray(0, s.length)) === s;
  let lines: ResumeLine[];
  if (starts('%PDF-')) lines = await pdfLines(bytes);
  else if (starts('PK')) {
    lines = await docxLines(bytes).catch(() => {
      throw new Error('That file couldn’t be read. Save it as PDF or Word (.docx).');
    });
  } else if (/\.txt$/i.test(file.name) || file.type === 'text/plain') lines = textLines(new TextDecoder().decode(bytes));
  else throw new Error('That file isn’t a PDF or a Word (.docx) file. Save your resume as one of those.');
  if (lines.map((l) => l.text).join('').trim().length < 100) throw new Error('No text found in that file (it may be a scanned image). Try another file, or paste the text.');
  return lines;
}
