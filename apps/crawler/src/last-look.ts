/**
 * A last look at a kind of work the rules in classify.ts gave a title, for words that mean something else beside others:
 * the "Writer" of a sportsbook takes bets, a "PLC Controller" is no accountant. Found by reading 3,000 live titles.
 */
import type { Field } from './types.ts';

const any = (...words: string[]): RegExp => new RegExp(`(?<![\\p{L}\\d])(?:${words.join('|')})(?![\\p{L}\\d])`, 'iu');

export const LAST_LOOK: Partial<Record<Field, Array<[Field, RegExp]>>> = {
  admin: [
    ['trades', any(String.raw`(?:packaging|shipping|rigging|sub-?assembly|restoration) team coordinator`, String.raw`team coordinator\b.*\b(?:assembly|epoxy|p[1-4])`)],
    ['hospitality', any('cafeteria coordinator', 'cafe concierge', 'associate team leader')],
    ['education', any('child development center')],
  ],
  design: [
    ['marketing', any(String.raw`directors? of development`)],
    // Robots' motion, not moving pictures.
    ['software', any(String.raw`motion plan\w*`, 'software engineering', String.raw`(?:ui|ux|ui[ /]ux|ux[ /]ui|front ?end)\b(?!.*\bdesign\b).{0,30}\b(?:engineer|developer|engineering lead)s?`)],
    ['engineering', any(String.raw`(?:pcb|fpga|rf|emc|photonic|circuit|electronic(?: systems?)?|wiring|wire|low observables|structures|traffic engineering|motion systems)\b.{0,30}\b(?:design|designer|engineer)\w*`, String.raw`design (?:release|reliability|verific?tion) engineer`)],
  ],
  education: [
    ['healthcare', any(String.raw`(?:care|chronic care management|community living skills|family support) (?:\(\w+\) )?(?:care )?coach`, '(?<!kids )care facilitator', 'direct support professional', 'aprn')],
    ['trades', any(String.raw`greenhouse (?:and|&) nursery`)],
    ['hospitality', any(String.raw`stocking \d coach`)],
    ['sales', any('sales acceleration')],
  ],
  finance: [
    // A device or a post that controls something, not the head of the books.
    ['engineering', any('plc')],
    ['trades', any('maintenance controller', 'conveyor controller', String.raw`numerical control\w* programmer`, 'plant operator', 'equipment servicer')],
    ['operations', any('mrp controller', 'asset management and inventory control')],
    ['hospitality', any('rooms controller', 'stock controller')],
    ['healthcare', any('drug and alcohol', 'biomedical asset')],
    ['security', any('intelligence collection', 'humint')],
    ['it', any(String.raw`(?:it|hardware|a/v|audio visual) asset management`)],
  ],
  marketing: [
    ['hospitality', any('(?:keno|ticket|sports|sportsbook|specialty order) writer')],
    ['trades', any(String.raw`(?:service|service advisor|condition)[ /]+writer`)],
    ['operations', any('customs entry writer', 'equipment lifecycle')],
    ['engineering', any(String.raw`(?:data ?center lifecycle|rf communications|communications field) engineer`, String.raw`communications systems? (?:technician|requirements)`)],
    ['it', any(String.raw`unified communications (?:administrator|engineer)`)],
    ['finance', any('accounting manager')],
  ],
  people: [
    ['education', any('basketball trainer')],
    ['hospitality', any('pilates trainer')],
    ['healthcare', any('residential trainer', 'athletic training residency')],
  ],
  qa: [
    ['healthcare', any(String.raw`(?:qa|quality) coding`, 'coding (?:auditor|quality)', String.raw`(?:pre-?admissions?|pre-?admit) testing`, String.raw`(?:neuro)?psychologist`, String.raw`phlebotomist`)],
    ['finance', any('stress testing')],
    ['education', any('school testing', 'testing center', 'retiree-access testing')],
  ],
  science: [
    ['finance', any('equity (?:research|alpha)')],
    // The engineers who train AI models stand with machine learning.
    ['data', new RegExp(String.raw`\bresearch engineer(?:ing)?\b.*\b(?:ai|ml|nlp|speech|asr|models?|(?:post|pre)-?training|reinforcement|rl|evals?|evaluations?|agents?|agentic|inference|fine-?tuning|human-ai|moe|synthetic data|world models)\b|\b(?:ai|ml|nlp) research engineer\b`, 'i')],
  ],
  other: [
    ['healthcare', any(
      String.raw`(?:domestic|family|sexual|dating) (?:and sexual )?violence`, 'dv advocate', String.raw`p(?:sy|ys)chosocial`, 'targeted case management', String.raw`case man(?:a|e)?ge?r`, 'peer supervisor',
      String.raw`(?:residential|microshelter resident) (?:lead|support|services staff)`, 'residential services staff', 'house monitor', 'shelter staff', 'awake night', 'unit associate', 'wic director', 'coordinated entry', String.raw`co-responder`,
    )],
    ['education', any('sped', 'child development center', 'preschool', 'pre-k', String.raw`(?:hs|ms) (?:asst|head|assistant)\b.{0,12}`, 'lunch monitor', 'noon hour monitor')],
    ['finance', any(String.raw`(?:universal )?branch (?:ambassador|leader|representative)`, 'universal branch', 'itm representative', 'settlement negotiator')],
    ['legal', any(String.raw`partner - (?:appellate|litigation|labor|employment|corporate|tax|real estate)`)],
    ['hospitality', any(
      'bussing', 'buffet', String.raw`wait ?person`, 'garde manger', String.raw`caf[eé]`, String.raw`food ?service prep`, 'steakhouse', String.raw`lobby \w+ representative`,
      'bingo', 'cage', 'count team', 'drop count', 'drop representative', 'casino services', 'pit supervisor', 'rides? supervisor', 'coaster crew', 'deck crew', 'escape room', 'birthday party', 'costume character', 'mascot ambassador',
      String.raw`(?:gas|pump|carwash|vending|vending machine|hall|snow tubing|character|deck|casino|pool|lounge|aquatic|child play|experience) attendant`, 'attendant-pool', String.raw`(?:bike|climbing|adventure lead) guide`,
      String.raw`(?:early morning |overnight )?stocking(?: associate)?`, 'stockroom', String.raw`stock ?person`, String.raw`sales ?floor associate`, 'backroom associate', 'visual associate', 'cashwrap', 'markdown associate', 'key (?:carrier|holder)', String.raw`customer load ?out`,
      'custom framing', 'framing team', 'hairsylist', 'cosmoprof', String.raw`supervisor - (?:nike|converse)`, "men['’]?s grooming",
    )],
    ['trades', any(
      'lumper', 'roll tender', String.raw`picking (?:specialist|associate)`, 'pulp handler', 'furniture handler', 'batching bulk handler', 'package recovery', 'repack associate', 'mold builder', 'shipwright', 'sider', 'storeroom', 'excavation', 'quarry',
      String.raw`(?:precast|field) patcher`, 'grounds supervisor', String.raw`carpentry ?technician`, String.raw`project superintend[ae]nt`, 'converter builder', 'lamination', String.raw`ops supervisor - hub`, 'package center supervisor', 'track worker', 'dryer vent', 'additive tech', 'baler', 'short runner', 'materials handler', 'spray lead',
    )],
    ['trades', /^\W*handler\b/i],
  ],
};
