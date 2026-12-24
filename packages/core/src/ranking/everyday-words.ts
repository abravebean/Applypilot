/**
 * Everyday work words, for postings that name few skills by name: a housekeeper's says "scrub, mop, dust, laundry",
 * a dispatcher's "load boards". They are read only then, since in an office posting "cleaning" or "inventory" is
 * rarely what the job is about. Matched as written, like every other keyword.
 */
const WORDS = String.raw`
cleaning, vacuum(?:ing)?, laundry, disinfect(?:ing)?, sanitiz(?:e|ing), dusting, mop(?:ping)?, trash removal, restock(?:ing)?, stocking, dishwashing, dishes, linens
child ?care, toddlers?, infants?, preschool, potty training, diapering, homework help, meal prep, classroom management, tutoring, coaching, after[- ]school, youth programs?, summer camp
companionship, bathing, dressing, grooming, mobility assistance, transfers, medication reminders, personal care, dementia, hospice, elderly
patient records, medical records, dental records, dental hygiene, patient education, patient intake, treatment, assessments?, diagnosis, medication management, crisis intervention, counseling, psychotherapy, therapy, social work, psychology, licensure
routine maintenance, preventive maintenance, preventative maintenance, repairs?, installations?, inspections?, diagnostics?, diagnos(?:e|ing), brakes, engines?, transmissions?, power tools, hand tools, blueprints, specifications, ladders?, door hardware, dock equipment, electrical, plumbing, drywall, flooring, demolition, heavy equipment, landscaping
assembly, packaging, packing, labeling, shipping, receiving, order picking, pallet jack, forklift, production line, production goals, conveyor, machine operation, soldering, warehouse, inventory, quality checks?
load boards?, freight, owner[- ]operators?, brokers?, bols?, dispatch, deliver(?:y|ies), routes?, passengers?, traffic laws, bus safety, vehicle inspections?, driving
greet(?:ing)? (?:guests|customers|patients|visitors), guest services?, check(?:ing)?[- ]in, reservations?, appointments?, scheduling, phone calls, answering phones, filing, data entry, front desk, cash register, cash handling, food service, food prep, food preparation, food safety, table service, bussing, plating, recipes?, baking, coffee, bartending, banquets?, events?, event planning, upselling
test drives?, referrals?, cold calls?, lead generation, client relationships, customer relationships, sales goals, contracts?, invoices?, negotiat(?:e|ing|ion), proposals?
cameras?, teleprompter, lighting, audio, video production, video editing, live broadcasts?, post[- ]production, photography, photo editing, storytelling
security plans?, patrols?, access control, surveillance, emergency response, first aid, cpr
product plan, roadmaps?, retention, user research, onboarding, talent development, performance reviews?, document review, legal research, litigation, depositions?, drafting, translation, curriculum, lesson plans?, music lessons?, choreography, dance, swimming, fitness, nutrition`;

export const EVERYDAY: RegExp[] = WORDS.trim()
  .split(/,\s*|\n/)
  .filter(Boolean)
  .map((w) => new RegExp(`\\b${w.replace(/ (?!\?)/g, '[ -]')}\\b`, 'i'));
/** With fewer keywords than this, a posting's everyday words are read too. */
export const FEW_KEYWORDS = 8;
