import { describe, expect, it } from 'vitest';
import { boardPage, logoUrl, sniff } from '../scripts/fetch-logos.ts';
import { logoBadge } from '../src/render.ts';

describe('company logos', () => {
  it('reads the board page of systems that show a logo, and no others', () => {
    expect(boardPage('greenhouse:astranis')).toBe('https://job-boards.greenhouse.io/astranis');
    expect(boardPage('lever:palantir')).toBe('https://jobs.lever.co/palantir');
    expect(boardPage('ashby:ramp')).toBe('https://jobs.ashbyhq.com/ramp');
    expect(boardPage('workday:acme')).toBeNull();
  });

  it("finds the company's logo, never the job board's own", () => {
    const lever = '<img alt="Lever logo" src="/img/lever-logo.svg"><img alt="Palantir Technologies logo" src="https://cdn.example/p.png">';
    expect(logoUrl(lever, 'https://jobs.lever.co/palantir')).toBe('https://cdn.example/p.png');
    expect(logoUrl('<img src="https://cdn.example/a.jpg?1" alt="Astranis Logo">', 'https://job-boards.greenhouse.io/astranis')).toBe('https://cdn.example/a.jpg?1');
    expect(logoUrl('{"logoSquareImageUrl":"https://app.ashbyhq.com/api/images/x.png"}', 'https://jobs.ashbyhq.com/ramp')).toBe('https://app.ashbyhq.com/api/images/x.png');
    expect(logoUrl('<img alt="Team photo" src="https://cdn.example/t.jpg">', 'https://jobs.lever.co/x')).toBeNull();
    expect(logoUrl('<img alt="Acme logo" src="http://insecure.example/a.png">', 'https://jobs.lever.co/x')).toBeNull();
  });

  it('tells image types from their bytes', () => {
    expect(sniff(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toBe('png');
    expect(sniff(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('jpg');
    expect(sniff(Buffer.from('<svg onload="x()">'))).toBeUndefined();
  });

  it('shows the logo on plain lists but never on rows ranked by the resume', () => {
    const j = { company: 'Astranis', logo: '0123456789abcdef.png' };
    expect(logoBadge(j, '/')).toContain('<img src="/logos/0123456789abcdef.png"');
    expect(logoBadge(j, '/', false)).not.toContain('<img');
    expect(logoBadge({ company: 'Acme Corp' }, '/')).toContain('>AC<');
  });
});
