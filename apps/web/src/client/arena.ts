/**
 * The Mission control arena: a neon radar with the twelve agents as bots around a cyber-ninja boss. Purely decoration
 * over the real run: each bot fires while its agent works and keeps firing once done, the boss's bar drops one
 * twelfth per finished agent, and when the mission ends his visor turns blue. Everything moves with CSS transforms,
 * opacity and stroke offsets (no canvas, no per-frame script), it pauses off-screen, and stays still under reduced motion.
 */
import type { AgentId } from '../lab/mission.ts';

export interface Bot { code: string; kanji: string; what: string; hue: number }

/** A code name, a kanji and a 2-3 word "what it actually is" for each agent. */
export const BOTS: Record<AgentId, Bot> = {
  intake: { code: 'YOMI-01', kanji: '読', what: 'Posting reader', hue: 199 },
  skills: { code: 'KAZU-02', kanji: '数', what: 'Skill matcher', hue: 262 },
  walls: { code: 'TATE-03', kanji: '盾', what: 'Deal-breaker scan', hue: 290 },
  odds: { code: 'HOSHI-04', kanji: '星', what: 'Interview odds', hue: 190 },
  evidence: { code: 'SHOKO-05', kanji: '証', what: 'Proof finder', hue: 275 },
  swarm: { code: 'MURE-06', kanji: '群', what: 'Strategy race', hue: 210 },
  optimizer: { code: 'MICHI-07', kanji: '道', what: 'Page search', hue: 250 },
  critic: { code: 'HARI-08', kanji: '針', what: 'Gap checker', hue: 300 },
  proof: { code: 'MAKOTO-09', kanji: '誠', what: 'Fact checker', hue: 185 },
  writer: { code: 'FUDE-10', kanji: '筆', what: 'Cover letter', hue: 268 },
  pilot: { code: 'TE-11', kanji: '手', what: 'Form dry-run', hue: 220 },
  director: { code: 'SHOGUN-12', kanji: '将', what: 'Final call', hue: 285 },
};

/** A small bot; one shared gradient per hue keeps the markup light. */
export const botSvg = (hue: number, cls = 'bot') =>
  `<svg class="${cls}" viewBox="0 0 48 48" aria-hidden="true" style="--h:${hue}"><path d="M24 3l3 6h-6z" class="b-s"/><rect x="10" y="9" width="28" height="20" rx="6" class="b-o"/><rect x="15" y="16" width="18" height="5" rx="2.5" class="b-v"/><path d="M14 31h20l4 12H10z" class="b-o"/><rect x="36" y="33" width="10" height="3" rx="1.5" class="b-s"/></svg>`;

const NINJA = `<svg class="ninja" viewBox="0 0 48 48" aria-hidden="true">
<path d="M40 4L22 30" class="n-blade-glow"/><path d="M40 4L22 30" class="n-blade"/><path d="M21 28l4 3" class="n-trim" stroke-width="2.5"/>
<path d="M10 46l4-16c2-4 6-6 10-6s8 2 10 6l4 16z" class="n-body"/><path d="M17 34l7 5 7-5" class="n-trim" stroke-width="1.2" fill="none"/>
<path d="M12 18c0-7 5-12 12-12s12 5 12 12-5 10-12 10-12-3-12-10z" class="n-head"/>
<path d="M12 14h24M12 14l-6 3M12 15l-5 6" class="n-band"/>
<rect x="12.5" y="14.8" width="23" height="9" rx="4.5" class="n-glow"/><rect x="15" y="17" width="18" height="4.5" rx="2.2" class="n-visor"/><rect x="16" y="18" width="16" height="2.5" rx="1.2" class="n-core"/>
<path d="M4 34l3-3 3 3-3 3z" class="n-star"/></svg>`;

const R = 41; // node radius, in % of the ring's box
/** The radar's static markup: rings, sweep, twelve beams and bots, and the boss. Built once per mission. */
export function arenaHtml(ids: readonly AgentId[]): string {
  const at = (i: number) => {
    const a = (i / ids.length) * 2 * Math.PI - Math.PI / 2;
    return [50 + R * Math.cos(a), 50 + R * Math.sin(a)] as const;
  };
  const beams = ids.map((_, i) => {
    const [x, y] = at(i);
    return `<line class="beam" data-i="${i}" x1="${x.toFixed(2)}" y1="${y.toFixed(2)}" x2="50" y2="50" pathLength="100" style="--d:${(i * 0.17).toFixed(2)}s;--h:${BOTS[ids[i]!].hue}"/>`;
  }).join('');
  const nodes = ids.map((id, i) => {
    const [x, y] = at(i);
    return `<div class="node" data-i="${i}" style="left:${x.toFixed(2)}%;top:${y.toFixed(2)}%">${botSvg(BOTS[id].hue)}<span>${BOTS[id].code}</span></div>`;
  }).join('');
  return `<div class="rring"><div class="sweep"></div><svg class="beams" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${beams}</svg>${nodes}
<div class="boss"><div class="boss-fig">${NINJA}<i class="shock"></i></div><b class="boss-n">BOSS · ONI-NINJA</b><div class="hp boss-hp" role="img" aria-label="Boss health 100%"><i style="width:100%"></i></div></div></div>`;
}

/** Moves the arena to agent `active` (= ids.length when the mission is done). */
export function updateArena(root: HTMLElement, active: number, total: number) {
  const done = active >= total;
  (root.closest<HTMLElement>('.lab-arena') ?? root).classList.toggle('won', done);
  for (const el of root.querySelectorAll<HTMLElement | SVGElement>('[data-i]')) {
    const i = Number(el.dataset.i);
    el.classList.toggle('fire', i === active);
    el.classList.toggle('shot', i < active && !done);
    el.classList.toggle('off', i > active);
  }
  const hp = Math.max(0, Math.round(100 - (100 * Math.min(active, total)) / total));
  const bar = root.querySelector<HTMLElement>('.boss-hp')!;
  bar.querySelector('i')!.style.width = `${hp}%`;
  bar.setAttribute('aria-label', `Boss health ${hp}%`);
  root.querySelector('.boss-n')!.textContent = done ? 'ONI-NINJA · DEFEATED' : 'BOSS · ONI-NINJA';
}

/** Pauses every animation in the arena while it is off-screen. */
export function pauseOffscreen(root: HTMLElement) {
  if (!('IntersectionObserver' in window)) return;
  new IntersectionObserver(([e]) => root.classList.toggle('paused', !e!.isIntersecting)).observe(root);
}
