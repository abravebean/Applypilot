import { describe, expect, it } from 'vitest';
import { runLogCsv, runLogSummary, whyFor, type RunLogRow } from '../src/apply/run-log.ts';
import { toneFindings } from '../src/tailoring/tone.ts';

const row: RunLogRow = {
  at: '2026-12-10T01:00:00.000Z',
  batchId: 'b1',
  applicationId: 'app_1',
  person: 'brandon',
  jobId: '7',
  company: 'Acme, Inc.',
  title: 'QA Analyst',
  url: 'https://job-boards.greenhouse.io/acme/jobs/1',
  mode: 'dry',
  outcome: 'needs_review',
  reason: '1 question(s) need your answer',
  fields: [{ label: 'Are you authorized to work in the US?', required: true, key: 'work_authorization', kind: 'option', value: 'Yes', why: whyFor('work_authorization') }],
  unanswered: [{ label: 'Describe a "hard" bug', reason: 'question not covered by answers.yaml' }],
  evidence: { screenshot: 'shots/filled.png', valuesFile: 'values.json', valuesHash: 'abc' },
  tone: [],
};

describe('run log', () => {
  it('says where each answer came from', () => {
    expect(whyFor('work_authorization')).toMatch(/answers: authorized/);
    expect(whyFor('eeo_race')).toMatch(/decline/);
    expect(whyFor(undefined)).toBe('no rule');
  });

  it('CSV: one row per job, quoted, formulas from web text neutralized', () => {
    const csv = runLogCsv([row, { ...row, company: '=HYPERLINK("http://evil")' }]);
    const lines = csv.trim().split('\r\n');
    expect(lines[0]).toMatch(/^"at","person","company"/);
    expect(csv).toContain('"Acme, Inc."');
    expect(csv).toContain('Are you authorized to work in the US? = Yes (answers: authorized to work in the US)');
    expect(csv).toContain('Describe a ""hard"" bug');
    expect(csv).toContain(`"'=HYPERLINK(""http://evil"")"`);
  });

  it('summary lists what needs the person', () => {
    const s = runLogSummary([row, { ...row, outcome: 'ready', reason: null, unanswered: [] }]);
    expect(s).toMatch(/^2 jobs: 1 ready for approval, 1 need answers/);
    expect(s).toContain('? Describe a "hard" bug');
    expect(s).toContain('screenshot: shots/filled.png');
  });
});

describe('tone: AI wording is held back, plain wording passes', () => {
  it('holds stock and AI phrases', () => {
    const f = toneFindings('I am thrilled to apply. My career is a tapestry of growth, a testament to my unwavering drive.');
    expect(f.filter((x) => x.severity === 'hold').map((x) => x.why)).toEqual(['stock enthusiasm', 'common AI wording']);
  });

  it('notes clichés without holding', () => {
    const f = toneFindings('Results-driven QA analyst passionate about quality.');
    expect(f.every((x) => x.severity === 'note')).toBe(true);
    expect(f.length).toBe(1);
  });

  it("passes ApplyPilot's own cover-letter template and plain resume lines", () => {
    const letter = [
      'I am applying for the QA Analyst position at Acme.',
      'QA analyst with 4 years of manual and automated testing for web and mobile apps.',
      'Highlights from my experience:\n- Wrote 300 Playwright tests covering checkout (QA Analyst, Shopify)',
      'My resume is attached. Thank you for your time and consideration.',
    ].join('\n\n');
    expect(toneFindings(letter)).toEqual([]);
  });
});
