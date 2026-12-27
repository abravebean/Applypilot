/**
 * "Hiring immediately", "immediate start", "urgently hiring": the employer says it wants someone now. "Now hiring" alone
 * is on half of all adverts and says nothing more than the listing does, and "report to your immediate supervisor",
 * "benefits start immediately" are about something else.
 */
const SAYS = new RegExp(
  [
    String.raw`\b(?:hiring|interviewing) (?:\w+ ){0,3}(?:immediately|right away|asap|a\.s\.a\.p|urgently|today|this week)\b`,
    String.raw`\b(?:immediately|urgently|actively and immediately) (?:hiring|seeking|looking|recruiting|needed)\b`,
    String.raw`\bimmediate(?:ly)? (?:hir(?:e|es|ing)|start(?:s|ing)?(?! date (?:of|for))|openings?|open positions?|vacanc(?:y|ies)|placements?|interviews?|positions? available|opportunit(?:y|ies) available|employment|work available|fill)\b`,
    String.raw`\b(?:urgent(?:ly)?) (?:hire|hiring|requirement|opening|vacancy)\b`,
    // "We have an immediate need for drivers", not "meeting the women's immediate needs".
    String.raw`\b(?:have|has|there is|in|is|are|created|fill(?:ing)?|(?:hiring|recruiting) for) (?:an? )?(?:possible,? |\w+ )?(?:immediate|urgent) needs?(?= (?:for|to (?:hire|fill|add|recruit)|(?:in|at|within) our)\b|[.!,]|\s*$)`,
    String.raw`(?:^|[\n.!(–-]\s*)(?:immediate|urgent) needs?(?= for\b|\s*[!:)\n.–-]|\s*$| in [A-Z])`,
    String.raw`\b(?:start|begin|starting|starts|fill(?:ed)?|positions?) (?:work(?:ing)? |this position |a position )?(?:immediately|right away|asap|a\.s\.a\.p|as soon as (?:this week|tomorrow|today|possible))\b`,
    String.raw`\b(?:available|open) immediately\b|\bneeded (?:asap|immediately|now|right away)\b|\bsame[- ]day (?:hire|hiring|offers?|interviews?)\b|\bon[- ]the[- ]spot (?:hiring|offers?|interviews?|job offers?)\b|\bstart(?:ing)?(?: date)?\s*[:–-]\s*(?:asap|immediate(?:ly)?)\b|\bwalk[- ]in interviews?\b`,
  ].join('|'),
  'gi',
);
/** Pay, benefits and leave that start; a project's needs; what the person is asked to do at once. */
const OTHER = /\b(?:benefits?|insurance|coverage|vest\w*|match\w*|401\(?k\)?|pto|accru\w+|eligib\w+|holidays?|vacation|reports?|notify|notif\w+|respond\w*|escalat\w+|customers?|clients?['’]?s?|patients?|guests?|residents?|supervisor\w*|manager['’]s|address\w*|meet|assess\w*|bonus|training|review\w*|screening|applications|orders|hours|if|balanc\w+|days off|not|no|future|without|before)\b[^.!?;:•\n]{0,45}$/i;
const NOT_THIS = /^[^.!?;•\n]{0,25}\b(?:not|no longer|supervisor|family|needs of|care|attention|by the client|response|after|thinking|priorit|termination|upon (?:hire|start\w*|eligib\w*)|someone else)\b/i;

export const hiringNow = (title: string, text: string): boolean => {
  const all = `${title}\n${text}`;
  if (!/immediate|urgent|asap|a\.s\.a\.p|right away|same[- ]day|on[- ]the[- ]spot|walk[- ]in|as soon as|hiring (?:today|this week)|needed now/i.test(all)) return false;
  return [...all.matchAll(SAYS)].some((m) => {
    const before = /(?:^|[\n.!?;:•])([^\n.!?;:•]*)$/.exec(all.slice(Math.max(0, m.index - 80), m.index))?.[1] ?? '';
    return !OTHER.test(before) && !NOT_THIS.test(all.slice(m.index + m[0].length, m.index + m[0].length + 60));
  });
};
