import { AnswersSchema, MasterResumeSchema, ProfileSchema, RulesSchema, TargetsSchema, type Employer, type MasterResume } from '../config/schema.ts';
import type { BotConfig } from '../config/types.ts';
import type { TailorConfig } from '../tailoring/fit.ts';
import { titleLooksRelevant } from '../discovery/normalize.ts';
import { STATE_NAMES } from '../config/states.ts';
import { educationFrom } from './education.ts';

export const LANGUAGE_LEVELS = ['basic', 'conversational', 'fluent', 'native'] as const;
export type LanguageLevel = (typeof LANGUAGE_LEVELS)[number];

/**
 * Creates a profile for another person from their reviewed resume draft and the answers THEY gave.
 *
 * What only the person can say (work authorization, sponsorship, salary, relocation, EEO, consent to share
 * data with employers) comes from the setup form, never from the resume. Missing answers are not filled in:
 * the bot then sends any form asking that question to the review queue.
 */
export interface PersonSetup {
  id: string;
  /**
   * Who runs the bot for this person (shown on the dashboard; gates real submissions).
   * Null for the user's own profile in the product app: they are the one applying.
   */
  managedBy: string | null;
  /** IANA time zone of the person. Defaults to America/Chicago for profiles made before this existed. */
  timezone?: string;
  contact: { firstName: string; lastName: string; email: string; phone: string; linkedin?: string; github?: string };
  location: { city: string; state: string; street?: string; zip?: string };
  experienceYears: number;
  master: MasterResume;
  targets: {
    /** Job titles to search for, e.g. ["Data Analyst", "BI Analyst"]. */
    titles: string[];
    /** Extra nearby cities that count as local. */
    nearbyCities: string[];
    remoteUs: boolean;
    /** Industry words that earn domain points, e.g. ["healthcare", "hospital"]. */
    industries: string[];
    /**
     * Use the built-in software-QA title rules. Unset = decide from the titles (older callers);
     * the product app always sends false unless the user turns the preset on.
     */
    qaPreset?: boolean;
    /** Company job boards found during setup. */
    employers?: Employer[];
  };
  answers: {
    authorizedToWorkInUs: boolean;
    requiresSponsorship: boolean;
    /** Expected yearly base salary in USD. Empty: salary questions are left for the person. */
    salaryUsd: number | null;
    /** Expected pay per hour in USD, for forms that ask by the hour. */
    hourlyUsd?: number | null;
    /** Their answer to "How did you hear about this job?" (e.g. "Company website", "Job board"). Empty: left for the person. */
    howDidYouHear?: string | null;
    /** The next ones may be left out of a quick setup: unset, those questions are left for the person. */
    noticeWeeks?: number;
    willingToRelocate?: boolean;
    /** Work arrangements the person accepts, preferred first. */
    arrangements: Array<'remote' | 'hybrid' | 'onsite'>;
    over18?: boolean;
    /** "Do you have a relative working here?" Unset: that question is left for the person. */
    relativeAtCompany?: boolean;
    /** The rest are optional too: unset, that question is left for the person. */
    drugScreenOk?: boolean;
    boundByNonCompete?: boolean;
    driversLicense?: boolean;
    /** Holds an active security clearance now ("able to obtain one?" is a different question, never answered from this). */
    activeClearance?: boolean;
    willingToTravel?: boolean;
    /** Employers may text them about an application. Unset counts as No. */
    textsOk?: boolean;
    /** Worked before for companies they apply to. False: "ever worked here?" is No unless the company is on the resume. */
    workedForThemBefore?: boolean;
    /** Can do a job's essential duties, with or without accommodation. */
    /** Their US status, for citizenship and "US person" questions. */
    usCitizen?: boolean;
    greenCard?: boolean;
    essentialDutiesOk?: boolean;
    reliableTransportation?: boolean;
    backgroundCheckOk?: boolean;
    /** Languages they know and how well, as they picked it. Unset: a form's languages are left for the person. */
    languages?: Array<{ language: string; level?: LanguageLevel }>;
    /** Lets the bot tick required privacy/terms boxes on application forms. */
    consentDataProcessing: boolean;
  };
  /** The person's permission for real submissions. Null = dry runs only, until it is recorded. */
  authorization: { grantedBy: string; grantedAt: string; how: string } | null;
}


/** Resume rules for a person's own resume: every role keeps the title it has there, and it fits on one page. */
export function resumeRulesFor(master: MasterResume) {
  return {
    required_education_line: '',
    locked_titles: Object.fromEntries(master.experience.map((e) => [e.id, e.title])),
    forbidden_titles_for: {} as Record<string, string[]>,
    forbidden_terms: [] as string[],
    forbidden_patterns: [] as string[],
    forbid_degree_claims: false,
    max_pages: 1,
  };
}

/**
 * What tailoring needs, from a resume and the titles the person is after, and nothing else: no answers to
 * application questions are made up for it. Throws (zod) when the resume isn't complete enough to use.
 */
export function tailorConfig(master: MasterResume, titles: string[]): TailorConfig {
  const m = MasterResumeSchema.parse(master);
  return { master: m, targets: { role_family: 'custom', search_terms: titles }, rules: { resume_rules: resumeRulesFor(m), scoring: { domain_keywords: [] } } };
}

const url = (s: string | undefined) => (s ? (/^https?:\/\//.test(s) ? s : `https://${s}`) : undefined);

/**
 * The person's setup answers as the five config documents (profile, master resume, targets, rules, answers),
 * keyed by their file names. The extension keeps them in chrome.storage.
 * Validate with the schemas (see configFromSetup) before use.
 */
export function setupToFiles(s: PersonSetup): Record<string, unknown> {
  const state = s.location.state.toUpperCase();
  const stateName = STATE_NAMES[state] ?? state;
  // The built-in QA title rules fit QA people; everyone else is matched on their own titles.
  const qa = s.targets.qaPreset ?? (s.targets.titles.length > 0 && s.targets.titles.every((t) => titleLooksRelevant(t)));
  const education = educationFrom(s.master.education);
  const name = `${s.contact.firstName} ${s.contact.lastName}`.trim();
  return {
    'profile.yaml': {
      id: s.id,
      display_name: name,
      contact: {
        legal_first_name: s.contact.firstName,
        legal_last_name: s.contact.lastName,
        email: s.contact.email,
        phone: s.contact.phone,
        ...(url(s.contact.linkedin) ? { linkedin_url: url(s.contact.linkedin) } : {}),
        ...(url(s.contact.github) ? { github_url: url(s.contact.github) } : {}),
      },
      current_location: { city: s.location.city, state, country: 'US', timezone: s.timezone ?? 'America/Chicago',
        ...(s.location.street?.trim() ? { street: s.location.street.trim() } : {}), ...(s.location.zip?.trim() ? { postal_code: s.location.zip.trim() } : {}) },
      experience_years: s.experienceYears,
      master_resume: 'master-resume.yaml',
      ...(s.managedBy ? { managed_by: s.managedBy } : {}),
      ...(s.authorization
        ? { authorization: { granted_by: s.authorization.grantedBy, granted_at: s.authorization.grantedAt, how: s.authorization.how } }
        : {}),
    },
    'master-resume.yaml': s.master,
    'targets.yaml': {
      role_family: qa ? 'qa' : 'custom',
      search_terms: s.targets.titles,
      board_search_terms: s.targets.titles.slice(0, 5),
      locations: {
        remote_us: s.targets.remoteUs,
        metro: { name: `${s.location.city} area`, cities: [s.location.city, ...s.targets.nearbyCities], state },
      },
      experience: { max_years_preferred: Math.max(2, Math.ceil(s.experienceYears) + 2) },
      // Company boards found during setup; Google Jobs finds the rest and resolves them to company pages.
      employers: s.targets.employers ?? [],
      never_apply: [],
      sources: { ats_boards: true, google_jobs: true, linkedin_alert_emails: false, indeed_alert_emails: false, manual_urls: true },
      google_jobs: {
        max_pages_per_query: 1,
        locations: [`${s.location.city}, ${stateName}, United States`],
        remote_location: 'United States',
        monthly_search_budget: 60,
        every_n_days: 4,
      },
    },
    'rules.yaml': {
      llm: { enabled: false },
      scoring: {
        weights: { skills: 40, seniority: 20, domain: 15, location: 15 },
        title_match_points: 10,
        domain_keywords: s.targets.industries,
        senior_flag_min_years: Math.max(5, Math.ceil(s.experienceYears) + 3),
        senior_title_words: ['Senior', 'Sr.', 'Lead', 'Principal', 'Staff', 'Manager', 'Director'],
      },
      blockers: { degree_required_without_equivalent: s.master.education.length === 0, security_clearance: true, visa_restriction: true },
      apply: {
        auto_submit_min_score: 80,
        review_min_score: 60,
        max_auto_submissions_per_day: 10,
        pacing: { min_seconds_between_applications: 90, max_seconds_between_applications: 300 },
        never: { create_accounts: true, solve_captchas: true, guess_answers: true, apply_twice: true },
      },
      resume_rules: resumeRulesFor(s.master),
    },
    'answers.yaml': {
      work_authorization: {
        authorized_to_work_in_us: s.answers.authorizedToWorkInUs,
        requires_sponsorship_now_or_future: s.answers.requiresSponsorship,
        // Both ticked Yes says two things at once: the questions stay theirs.
        ...(s.answers.usCitizen === true && s.answers.greenCard !== true ? { us_status: 'citizen' } : s.answers.greenCard === true && s.answers.usCitizen !== true ? { us_status: 'permanent_resident' } : {}),
      },
      ...(s.answers.salaryUsd || s.answers.hourlyUsd
        ? { compensation: { ...(s.answers.salaryUsd ? { expected_annual_salary_usd: s.answers.salaryUsd } : {}), ...(s.answers.hourlyUsd ? { expected_hourly_usd: s.answers.hourlyUsd } : {}), answer_only_if_required: false } }
        : {}),
      ...(typeof s.answers.noticeWeeks === 'number'
        ? { availability: { notice_period_weeks: s.answers.noticeWeeks, start_date_answer: s.answers.noticeWeeks ? `${s.answers.noticeWeeks} weeks after offer acceptance` : 'Immediately' } }
        : {}),
      ...(typeof s.answers.willingToRelocate === 'boolean' ? { relocation: { willing_to_relocate: s.answers.willingToRelocate } } : {}),
      ...(s.answers.arrangements.length
        ? { work_arrangement: { preferred: s.answers.arrangements[0], accepts: s.answers.arrangements } }
        : {}),
      // Only what the person told us. "Previously employed here?" etc. stay unanswered, so those forms go to review.
      legal: {
        ...(typeof s.answers.over18 === 'boolean' ? { over_18: s.answers.over18 } : {}),
        ...(typeof s.answers.backgroundCheckOk === 'boolean' ? { background_check_ok: s.answers.backgroundCheckOk } : {}),
        ...(typeof s.answers.relativeAtCompany === 'boolean' ? { relative_employed_by_company: s.answers.relativeAtCompany } : {}),
        ...(typeof s.answers.drugScreenOk === 'boolean' ? { drug_screen_ok: s.answers.drugScreenOk } : {}),
        ...(typeof s.answers.boundByNonCompete === 'boolean' ? { bound_by_non_compete_or_non_solicit: s.answers.boundByNonCompete } : {}),
        ...(typeof s.answers.driversLicense === 'boolean' ? { drivers_license: s.answers.driversLicense } : {}),
        ...(typeof s.answers.activeClearance === 'boolean' ? { active_security_clearance: s.answers.activeClearance } : {}),
      },
      ...(typeof s.answers.willingToTravel === 'boolean' ? { travel: { willing: s.answers.willingToTravel } } : {}),
      standing: {
        ...(typeof s.answers.workedForThemBefore === 'boolean' ? { worked_for_employers_before: s.answers.workedForThemBefore } : {}),
        ...(typeof s.answers.essentialDutiesOk === 'boolean' ? { essential_duties_ok: s.answers.essentialDutiesOk } : {}),
        ...(typeof s.answers.reliableTransportation === 'boolean' ? { reliable_transportation: s.answers.reliableTransportation } : {}),
      },
      ...(s.answers.languages?.length ? { languages: s.answers.languages } : {}),
      ...(s.answers.howDidYouHear?.trim() ? { how_did_you_hear: { default: s.answers.howDidYouHear.trim() } } : {}),
      // From their own resume lines, and only where those are clear.
      ...(Object.keys(education).length ? { education } : {}),
      experience: {
        years_qa_text: `${s.experienceYears} years`,
        years_qa_for_ranges: s.experienceYears,
      },
      // Self-identification questions are always declined unless the person changes this file.
      eeo: {
        gender: 'decline',
        race_ethnicity: 'decline',
        hispanic_latino: 'decline',
        veteran_status: 'decline',
        disability_status: 'decline',
        sexual_orientation: 'decline',
        pronouns: 'decline',
      },
      learned: [],
      consent: { data_processing: s.answers.consentDataProcessing, ...(typeof s.answers.textsOk === 'boolean' ? { text_messages: s.answers.textsOk } : {}) },
    },
  };
}


/** Same documents as a validated BotConfig, for apps that don't keep files (the extension). */
export function configFromSetup(s: PersonSetup): BotConfig {
  const files = setupToFiles(s) as Record<string, unknown>;
  return {
    profileDir: '',
    profile: ProfileSchema.parse(files['profile.yaml']),
    master: MasterResumeSchema.parse(files['master-resume.yaml']),
    targets: TargetsSchema.parse(files['targets.yaml']),
    rules: RulesSchema.parse(files['rules.yaml']),
    answers: AnswersSchema.parse(files['answers.yaml']),
  };
}

/** "Aurora, Lakewood; Hoboken NJ, Jersey City, NJ" → the cities as listed, each with its state only when one is typed. */
export function cityList(typed: string): string[] {
  const out: string[] = [];
  for (const part of typed.split(/[,;\n]/).map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean)) {
    const own = /^(?:(.+?) )?([A-Z]{2})$/.exec(part) ?? /^()([A-Za-z]{2})$/.exec(part);
    const state = own?.[2]?.toUpperCase();
    if (!state || !(state in STATE_NAMES)) out.push(part.slice(0, 60));
    else if (own![1]) out.push(`${own![1].slice(0, 60)}, ${state}`);
    else if (out.length && !/, [A-Z]{2}$/.test(out.at(-1)!)) out[out.length - 1] += `, ${state}`;
  }
  return [...new Set(out)].slice(0, 20);
}
