import { formSize, type FormSize, type QuestionKind } from '@applypilot/core/apply/form-time.ts';
import { htmlToText } from '@applypilot/core/discovery/normalize.ts';

/**
 * Reads how long a job's application form is from what its job board publishes about it. Shapes recorded from live
 * forms on 2026-12-24. Null when the board says nothing, or asks for something no time can be put on (a video).
 */
type Required = Array<{ label: string; kind: QuestionKind }>;

export interface GreenhouseForm {
  questions?: Array<{ label?: string | null; required?: boolean | null; fields?: Array<{ name?: string; type?: string }> }> | null;
  location_questions?: GreenhouseForm['questions'];
  /** "education_required" adds school, degree and field of study. */
  education?: string | null;
  demographic_questions?: { questions?: Array<{ required?: boolean | null }> | null } | null;
}

export function greenhouseForm(data: GreenhouseForm): FormSize | null {
  if (!data.questions?.length) return null;
  const required: Required = [];
  for (const q of data.questions) {
    const types = (q.fields ?? []).map((f) => f.type ?? '');
    if (!q.required || q.fields?.[0]?.name === 'resume' || types.every((t) => t === 'input_hidden')) continue;
    const kind = types.includes('input_file') ? 'file' : types.some((t) => t.startsWith('multi_value')) ? 'choice' : types.includes('textarea') ? 'written' : 'typed';
    required.push({ label: q.label ?? '', kind });
  }
  // Its parts (place, latitude, longitude) are one box on the page.
  if (data.location_questions?.some((q) => q.required)) required.push({ label: 'City', kind: 'typed' });
  if (data.education === 'education_required') for (const label of ['School', 'Degree', 'Discipline']) required.push({ label, kind: 'choice' });
  for (const q of data.demographic_questions?.questions ?? []) if (q.required) required.push({ label: '', kind: 'choice' });
  return formSize(required);
}

/** The number Greenhouse knows a job by, from its link on Greenhouse or on the company's own site. */
export const greenhouseJobId = (url: string): string | null => /[?&]gh_jid=(\d+)/.exec(url)?.[1] ?? /greenhouse\.io\/.*\/jobs\/(\d+)/.exec(url)?.[1] ?? null;

interface BambooField {
  isRequired?: boolean | null;
  label?: string | null;
  question?: string | null;
  type?: string | null;
}
export type BambooForm = Record<string, BambooField | BambooField[] | null | undefined>;

const BAMBOO_KINDS: Record<string, QuestionKind> = { yes_no: 'choice', multi: 'choice', checkbox: 'choice', short: 'typed', long: 'written', file: 'file' };
const BAMBOO_CHOICES = new Set(['state', 'countryId', 'educationLevelId', 'genderId', 'ethnicityId', 'veteranStatusId', 'disabilityId']);

export function bambooForm(fields: BambooForm | null | undefined): FormSize | null {
  if (!fields?.email) return null;
  const required: Required = [];
  for (const [name, field] of Object.entries(fields)) {
    if (name === 'customQuestions' && Array.isArray(field)) {
      for (const q of field) if (q.isRequired) required.push({ label: q.question ?? '', kind: BAMBOO_KINDS[q.type ?? ''] ?? 'typed' });
    } else if (field && !Array.isArray(field) && field.isRequired && name !== 'resumeFileId') {
      const kind = name === 'references' ? 'written' : name.endsWith('FileId') ? 'file' : BAMBOO_CHOICES.has(name) ? 'choice' : 'typed';
      required.push({ label: field.label ?? '', kind });
    }
  }
  return formSize(required);
}

export interface RecruiteeForm {
  options_cv?: string | null;
  options_cover_letter?: string | null;
  options_phone?: string | null;
  options_photo?: string | null;
  open_questions?: Array<{ kind?: string | null; required?: boolean | null; body?: string | null }> | null;
}

const RECRUITEE_KINDS: Record<string, QuestionKind> = { boolean: 'choice', single_choice: 'choice', multi_choice: 'choice', legal: 'choice', string: 'typed', number: 'typed', date: 'typed', salary: 'typed', text: 'written', file: 'file' };

export function recruiteeForm(offer: RecruiteeForm): FormSize | null {
  if (!offer.open_questions || !offer.options_cv) return null;
  // Name and email are always asked.
  const required: Required = [{ label: 'Full name', kind: 'typed' }, { label: 'Email', kind: 'typed' }];
  if (offer.options_phone === 'required') required.push({ label: 'Phone', kind: 'typed' });
  for (const x of [offer.options_cover_letter, offer.options_photo]) if (x === 'required') required.push({ label: '', kind: 'file' });
  for (const q of offer.open_questions) {
    if (!q.required || q.kind === 'infobox') continue;
    const kind = RECRUITEE_KINDS[q.kind ?? ''];
    if (!kind) return null;
    required.push({ label: q.body ?? '', kind });
  }
  return formSize(required);
}

/** JazzHR puts the form on the job's own page, a required question marked with an asterisk in its label. */
export function jazzForm(html: string): FormSize | null {
  const form = /class=["']job-form-fields["'][\s\S]*?<\/form>/i.exec(html)?.[0];
  if (!form?.includes('resumator-email-value')) return null;
  const required: Required = [];
  for (const group of form.split(/<div\b[^>]*\bclass=["']form-group["'\s]/i).slice(1)) {
    const label = /<label\b([^>]*)>([\s\S]*?)<\/label>/i.exec(group);
    if (!label || !/class=["']asterisk/i.test(label[2]!) || /resumator-resume-/.test(label[1]!)) continue;
    const kind = /<textarea\b/i.test(group) ? 'written' : /type=["']file/i.test(group) ? 'file' : /<select\b|type=["'](?:checkbox|radio)/i.test(group) ? 'choice' : 'typed';
    required.push({ label: htmlToText(label[2]!).replace(/\*\s*$/, '').trim(), kind });
  }
  return required.length ? formSize(required) : null;
}
