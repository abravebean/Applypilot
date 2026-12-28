import type { ResumeDraft } from '@applypilot/core/onboard/parse-resume.ts';
import type { Person } from './people.ts';

const plain = (s: string) => s.replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase();

/** Every fact of the person that the reader got wrong or left out, in words; empty when all of it came back. */
export function mistakes(p: Person, d: ResumeDraft): string[] {
  const out: string[] = [];
  const m = d.master;
  const same = (what: string, got: string, want: string) => plain(got) !== plain(want) && out.push(`${what}: "${got}" for "${want}"`);
  const listed = (what: string, got: string[], want: string[]) => {
    const [g, w] = [got.map(plain), want.map(plain)];
    for (const [i, x] of w.entries()) if (!g.includes(x)) out.push(`${what} missing: "${want[i]}"`);
    for (const [i, x] of g.entries()) if (!w.includes(x)) out.push(`${what} made of something else: "${got[i]}"`);
  };
  same('name', d.name, p.name);
  same('email', d.email, p.email);
  same('phone', d.phone.replace(/\D/g, ''), p.phone.replace(/\D/g, ''));
  same('city', d.location, p.city);
  same('summary', m.summaries[0]!.text, p.summary ?? '');
  if (m.experience.length !== p.jobs.length) out.push(`${m.experience.length} jobs for ${p.jobs.length}: ${m.experience.map((e) => `${e.title} @ ${e.company}`).join('; ')}`);
  else
    for (const [i, j] of p.jobs.entries()) {
      const e = m.experience[i]!;
      same(`job ${i + 1} title`, e.title, j.title);
      same(`job ${i + 1} employer`, e.company, j.company);
      same(`job ${i + 1} place`, e.location ?? '', j.place);
      same(`job ${i + 1} dates`, `${e.start} ${e.end}`, `${j.start} ${j.end}`);
      if (e.detail) out.push(`job ${i + 1} has more than it said: "${e.detail}"`);
      if (e.bullets.length !== j.points.length || e.bullets.some((b, n) => plain(b.text) !== plain(j.points[n]!))) out.push(`job ${i + 1} points: ${JSON.stringify(e.bullets.map((b) => b.text))}`);
    }
  listed('skill', m.skills.flatMap((s) => s.items), Object.values(p.skills).flat());
  const school = plain(m.education.map((e) => `${e.line} ${e.detail ?? ''}`).join(' '));
  for (const s of p.school) for (const x of [s.degree, s.school, s.year]) if (!school.includes(plain(x))) out.push(`school missing: "${x}" in "${school}"`);
  const other = m.education.length > p.school.length * 3;
  if (other) out.push(`too much under school: ${m.education.map((e) => e.line).join('; ')}`);
  listed('certificate', m.certifications, p.certs ?? []);
  if (m.projects.length !== (p.projects?.length ?? 0)) out.push(`${m.projects.length} projects`);
  for (const [i, x] of (p.projects ?? []).entries()) {
    const got = m.projects[i];
    if (!got) continue;
    same(`project ${i + 1}`, `${got.name} ${got.detail ?? ''}`, `${x.name} ${x.tools}`);
    if (plain(got.bullets.map((b) => b.text).join('\n')) !== plain(x.points.join('\n'))) out.push(`project ${i + 1} points: ${JSON.stringify(got.bullets.map((b) => b.text))}`);
  }
  if (p.more) {
    const section = m.sections?.find((s) => plain(s.heading) === plain(p.more!.heading));
    if (plain((section?.lines ?? []).map((l) => l.text).join('\n')) !== plain(p.more.points.join('\n'))) out.push(`${p.more.heading}: ${JSON.stringify(section ?? null)}`);
  }
  return out;
}
