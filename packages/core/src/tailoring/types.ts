import type { MasterResume, SectionKind } from '../config/schema.ts';

export interface Bullet {
  id: string;
  text: string;
}

/** A one-page resume for one job. Every field must trace back to the master. */
export interface TailoredResume {
  contact: MasterResume['contact'];
  summary: { id: string; text: string };
  skills: Array<{ category: string; items: string[] }>;
  experience: Array<{
    id: string;
    title: string;
    company: string;
    location: string | null;
    start: string;
    end: string;
    bullets: Bullet[];
  }>;
  projects: Array<{ id: string; name: string; url?: string | undefined; bullets: Bullet[] }>;
  certifications: string[];
  education: string[];
  /**
   * The page's sections in the resume's own order, under its own headings. `ids` names the experience and project
   * ids (or skill categories) a section shows; `lines` are the lines of an education, certifications or other
   * section, as the master holds them. Without it the page uses the standard headings.
   */
  sections?: PageSection[];
}

export interface PageSection {
  heading: string;
  kind: SectionKind;
  ids?: string[];
  lines?: Array<{ text: string; bullet?: boolean }>;
}
