/**
 * The kind of work of a job at a school, where a word in the title means something else than elsewhere: a superintendent
 * runs the schools and not a building site, an aide helps in a classroom and not at a bedside, a nutrition assistant cooks lunch.
 */
import type { Field, IndexedJob } from '../../crawler/src/types.ts';

/** "Marlow ISD", "Kettering City Schools", "Northside Charter Academy"; not a shop or a sports club with "Academy" in its name. */
const A_SCHOOL = new RegExp([
  String.raw`\b(?:C?ISD|I\.S\.D\.?|C?USD|SAU|BOCES|(?:school|academy) (?:district|corporation|system)|schools?,? (?:inc|district|network)|board of education|unified (?:sd|dist(?:rict)?)|charter schools?|catholic schools?|school)\b`,
  String.raw`\b(?:public|community|city|county|area|local|consolidated|central|independent|elementary|high|catholic|christian|preparatory|prep|parish|township|regional|village) schools?\b`,
  String.raw`\bunified(?: \d+)?\W*$`,
  String.raw`\bschools(?: of [\w .'-]+)?\W*$`,
].join('|'), 'i');
/** Schools for grown-ups, and companies that serve schools. */
const NOT_FOR_CHILDREN = /\b(?:university|college|business school|law school|medical school|school of (?:medicine|law|business|nursing|music|craft|anesthesia|visual arts)|graduate school|paul mitchell|growth fund|driving school|school (?:bus|photo\w*|portraits|business|specialty|nutrition|food|health)|flight school|swim school|scholastic|staffing)\b/i;

const OFFICE = /\b(?:secretary|secretaries|clerk|clerical|receptionist|bookkeeper|office|admin\w* (?:assistant|associate|professional|coordinator)|executive assistant|assistant to|asst\.? to)\b/i;
const HEALTH = /\b(?:health|nurs(?:e|es|ing)|LPN|RN|LVN|CNA|medical|occupational|physical|speech|therap\w*|psycholog\w*|social work\w*|SLPA?|OTA?|PTA?|COTA|BCBA|RBT|ABA|behavior analysts?|patholog\w*|audiolog\w*|hearing|vision|diabet\w*|athletic trainer|clinic(?:al)?|dental)\b/i;

const RUNS_THE_SCHOOL = /\b(?:principal|superintendent)\b(?!['’]s)/i;
const OF_BUILDINGS = /\b(?:construction|grounds|facilit(?:y|ies)|buildings?|maintenance|custodial|transportation|site)\b/i;
const OF_SOMETHING_ELSE = /\b(?:human (?:resources?|capital)|HR|personnel|talent|finance|financial|business|operations?|technology|information|engineer|analyst|architect|consultant|scientist|designer|developer|manager|account\w*)\b/i;
const TEACHES = /\b(?:teachers?|tchr|tutors?|paraprofessionals?|paraeducators?|guest (?:educator|teacher)|(?:(?:head|assistant|asst\.?) )?coach(?:es)?|coaching positions?|color guard|marching band|(?<!social )media specialist)\b/i;
const ABOUT_TEACHERS = /\b(?:recruit\w*|recruiting|credential\w*|payroll|benefits|human resources|HR|certification)\b/i;
const FEEDS = /\b(?:(?:child |student |school |and )?nutrition(?:ist)?|nutrition(?:al)? services?|cafeteria|food services?|lunch (?:aide|server|worker)|kitchen)\b/i;
const FEEDS_BY_RANK = /\b(?:director|dieti[ct]ian|registered|teacher|mechanic|repair|custodian|warehouse|driver|equipment|playground|recess|monitors?|supervisor|maintenance|safety|payroll|account\w*|senior technician)\b/i;
const WATCHES = /\b(?:cafeteria\b.*\b(?:monitors?|aides?)(?!.*\bserver)|(?:lunch(?:[ -]?room)?|recess|noon(?:[ -](?:hour|time|duty))?|playground|hall(?:way)?)\b.*\b(?:monitors?|supervis(?:ors?|ion)|aides?|assistants?|duty)|noon (?:hour|duty))\b/i;
const COOKS = /\b(?:food services?|nutrition|cook|catering|server)\b/i;
const RIDES_ALONG = /\b(?:(?:bus|van)(?: \w+)? (?:aides?|assistants?|attendants?|monitors?|chaperones?|riders?)|transportation (?:aides?|attendants?|(?:car )?monitors?))\b/i;
const HELPS_IN_CLASS = /\b(?:aides?|paras?|long[- ]term sub(?:stitute)?s?|LTS|kindergarten|pre-?k|nursery|after ?care|extended (?:day|care)|before (?:and|&) after)\b/i;
const HELPS_PUPILS = /\b(?:student|classroom|bilingual|special (?:needs|ed(?:ucation)?)|behavior support|instructional|teaching|supervision|reading|media|library|ESL|EL|ELL|ARD|early (?:childhood|literacy))\b.*\b(?:assistants?|asst\.?)\b/i;

export const isSchool = (company: string): boolean => A_SCHOOL.test(company) && !NOT_FOR_CHILDREN.test(company);

/** "Contract Length: 186 days", "10-month contract": how many days of the year a school's own staff work, not a job that ends. */
const SCHOOL_YEAR = /\bcontract (?=(?:length|duration|term)\b)|(?<=\b(?:9|10|10\.5|11|12)[ -]?months? )contract\b/gi;
export const withoutSchoolYear = ({ company, description }: Pick<IndexedJob, 'company' | 'description'>): string => (isSchool(company) ? description.replace(SCHOOL_YEAR, '') : description);

export function fieldAtSchool({ company, title }: Pick<IndexedJob, 'company' | 'title'>, field: Field): Field {
  if (field === 'education' || OFFICE.test(title) || !isSchool(company)) return field;
  if (RUNS_THE_SCHOOL.test(title)) {
    // "Assistant Superintendent for Business" is no builder either; one for human resources is already filed under people.
    return OF_BUILDINGS.test(title) || (field !== 'trades' && OF_SOMETHING_ELSE.test(title)) ? field : 'education';
  }
  if (TEACHES.test(title)) return ABOUT_TEACHERS.test(title) || HEALTH.test(title) ? field : 'education';
  if (RIDES_ALONG.test(title)) return 'trades';
  if (WATCHES.test(title) && !COOKS.test(title)) return 'education';
  if (FEEDS.test(title)) return FEEDS_BY_RANK.test(title) ? field : 'hospitality';
  if (field === 'healthcare' && !HEALTH.test(title) && (HELPS_IN_CLASS.test(title) || /\bcounselors?\b/i.test(title))) return 'education';
  if (field === 'admin' && HELPS_PUPILS.test(title) && !/\bdepartment\b/i.test(title)) return 'education';
  if (field === 'software' && /\bdirector of technology\b/i.test(title)) return 'it';
  return field;
}
