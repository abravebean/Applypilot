/**
 * The on-device model (MiniLM int8) end to end in Node: tokenizer + ONNX Runtime + calibrated matcher.
 * Skips when scripts/fetch-model.py hasn't built apps/web/.model (CI builds it; the site works without it).
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as ort from 'onnxruntime-web';
import { configFromSetup } from '@applypilot/core/onboard/setup.ts';
import { cosine, loadEmbedder, similarity, type Ort } from '../src/lab/embed/minilm.ts';
import { encode, parseVocab } from '../src/lab/embed/wordpiece.ts';
import { PERSONAS, SAMPLE_JOBS } from '../src/lab/personas.ts';
import { evidenceTexts, runMission, textsToEmbed } from '../src/lab/mission.ts';
import { loadEntailer } from '../src/lab/embed/nli.ts';
import { encodeUnigram, parseUnigram } from '../src/lab/embed/unigram.ts';
import { entailmentSimilarity, shortlist, SHORTLIST } from '../src/lab/embed/shortlist.ts';
import { MIN_PRECISION, trainMatcher } from '../src/lab/calibrate.ts';
import { EVAL_TEXTS } from '../src/lab/eval-set.ts';
import { OWNER_LABELS } from '../src/lab/owner-labels.ts';
import { auc } from '../src/lab/calibrate.ts';
import { lexicalMatrix } from '../src/lab/matrix.ts';

const dir = join(import.meta.dirname, '../.model');
const has = existsSync(join(dir, 'model.json'));

describe.skipIf(!has)('on-device model', () => {
  const load = async () => {
    (ort as unknown as { env: { wasm: { numThreads: number } } }).env.wasm.numThreads = 1;
    return loadEmbedder(ort as unknown as Ort, readFileSync(join(dir, 'minilm-int8.onnx')), parseVocab(readFileSync(join(dir, 'vocab.txt'), 'utf8')));
  };

  it('tokenizes exactly like the Hugging Face tokenizer the model was trained with', () => {
    const vocab = parseVocab(readFileSync(join(dir, 'vocab.txt'), 'utf8'));
    const ref = JSON.parse(readFileSync(join(dir, 'tokens.json'), 'utf8')) as Record<string, number[]>;
    expect(Object.keys(ref).length).toBeGreaterThan(10);
    for (const [text, ids] of Object.entries(ref)) expect(encode(text, vocab), text).toEqual(ids);
  });

  it('on the owner\'s held-out labels (look-alike negatives), the matcher is near chance, so it only suggests', async () => {
    const e = await load();
    const texts = [...new Set([...EVAL_TEXTS, ...OWNER_LABELS.flatMap(([a, b]) => [a, b])])];
    const vs = await e.embed(texts);
    const sim = similarity(new Map(texts.map((t, i) => [t, vs[i]!])));
    const m = trainMatcher(sim.cosine, sim.late);
    const reqs = [...new Set(OWNER_LABELS.map(([a]) => a))];
    const lines = [...new Set(OWNER_LABELS.map(([, b]) => b))];
    const lex = lexicalMatrix(reqs, lines, [], texts);
    const ps = OWNER_LABELS.map(([a, b]) => m.predict(lex[reqs.indexOf(a)]![lines.indexOf(b)]!, sim.cosine(a, b) ?? 0, sim.late?.(a, b) ?? null));
    const score = auc(ps, OWNER_LABELS.map(([, , y]) => y));
    console.log(`owner held-out AUC ${score.toFixed(3)} on ${OWNER_LABELS.length} pairs`);
    // Measured 0.472 after two labels were corrected, 0.504 before (Dec 2026): on look-alike negatives the matcher is at chance, which is why the page only lets it
    // suggest a line and leaves the call to the person. If this rises well above 0.5, revisit that claim.
    expect(score).toBeGreaterThan(0.35);
    expect(m.informative).toBe(false);
  });

  it('ranks meaning over shared words, and the matcher in use is better than chance out of fold', async () => {
    const e = await load();
    const [req, yes, pun] = await e.embed(['Active Texas RN license', 'Registered nurse, licensed by the Texas Board of Nursing', 'Repaired Texas Instruments calculators for a school district']);
    expect(cosine(req!.vec, yes!.vec)).toBeGreaterThan(cosine(req!.vec, pun!.vec));
    const vs = await e.embed(EVAL_TEXTS);
    const sim = similarity(new Map(EVAL_TEXTS.map((t, i) => [t, vs[i]!])));
    const m = trainMatcher(sim.cosine, sim.late);
    expect(m.mode).toBe('semantic');
    const used = m.models.find((x) => x.used)!.metrics;
    // Better than chance with its whole interval (the set is built to fool word overlap, so beating word overlap
    // proves little; the interval clearing 0.5 is the claim the page makes).
    expect(used.aucLo).toBeGreaterThan(0.5);
    expect(used.aucLo).toBeLessThanOrEqual(used.auc);
    expect(used.aucHi).toBeGreaterThanOrEqual(used.auc);
    expect(m.ranks).toBe(true);
    // Held out, too few of its "met" calls cite the right line, so on this set it only suggests (the page says so).
    // If a better scorer clears the bar, this flips and the page starts claiming proof: that should be a decision.
    expect(m.informative).toBe(used.precision >= 0.5);
    expect(m.informative).toBe(false);
    // The known limit, stated on the page: topic is easy, look-alikes and near misses are not.
    expect(used.byKind.other).toBeGreaterThan(used.byKind.lookalike);
    expect(used.top1).toBeGreaterThan(0);
    expect(used.top1).toBeLessThanOrEqual(1);
    // The conformal rule keeps its promise out of fold (alpha 0.1, with a little slack for the cross-fitting).
    // Requirement-level, and judged by cut-offs set without the requirement's fold.
    expect(m.falseYes).toBeLessThanOrEqual(0.15);
    // The miss rate covers every requirement with a proof line (a wrong citation is a miss), so it is 1 − recall,
    // not a rate over the easy cases where the proof ranked first.
    expect(m.falseNo).toBeCloseTo(1 - used.recall, 9);
    expect(m.calledNo).toBeLessThanOrEqual(m.falseNo);
    expect(m.weights.slice(1).every(([, w]) => w >= 0)).toBe(true);
  }, 60_000);

  it('runs every persona mission in semantic mode with the same safety outcomes', async () => {
    const e = await load();
    for (const p of PERSONAS) {
      const j = SAMPLE_JOBS.find((x) => x.persona === p.id)!;
      const cfg = configFromSetup(p.setup);
      const texts = textsToEmbed(j, cfg.master);
      const vs = await e.embed(texts);
      const sem = similarity(new Map(texts.map((t, i) => [t, vs[i]!])));
      const m = runMission({ ...j, posted: '2026-12-09', url: '' }, { master: cfg.master, titles: p.setup.targets.titles, years: p.setup.experienceYears, config: cfg, fictional: true, states: [p.setup.location.state] }, { today: '2026-12-11', sem });
      expect(m.matcher.mode).toBe('semantic');
      expect(m.matcher.ranks).toBe(true);
      expect(m.coverage!.byModel).toBe(m.matcher.informative);
      expect(m.coverage!.met + m.coverage!.unsure).toBeLessThanOrEqual(m.coverage!.total);
      // Suggestions only: no proof is claimed from the model, every pairing with a line is the person's call.
      if (!m.matcher.informative) {
        expect(m.critic.usable).toBe(false);
        expect(m.coverage!.met).toBe(m.evidence.pairs.filter((p) => p.listed).length);
        expect(m.verdict.call).not.toBe('apply');
      }
      // Proof on the page never goes down after the critic, and never exceeds what the resume can prove.
      if (m.critic.usable) {
        expect(m.critic.proven.after).toBeGreaterThanOrEqual(m.critic.proven.before);
        expect(m.critic.proven.after).toBeLessThanOrEqual(m.critic.proven.possible);
      }
      expect(['apply', 'review']).toContain(m.verdict.call);
      expect(m.violations).toEqual([]);
      expect(m.verified).toBe(m.provenance.length);
      expect(m.agents.find((a) => a.id === 'pilot')!.lines.at(-1)).toMatchObject({ kind: 'stop', text: expect.stringContaining('Submit: not pressed') });
    }
  }, 60_000);
});

const nliDir = join(import.meta.dirname, '../.model-nli');
const hasNli = has && existsSync(join(nliDir, 'nli.json'));

describe.skipIf(!hasNli)('on-device entailment model', () => {
  const read = (f: string) => JSON.parse(readFileSync(join(nliDir, f), 'utf8'));
  const vocab = () => parseUnigram(read('unigram.json'));
  const load = async () => {
    (ort as unknown as { env: { wasm: { numThreads: number } } }).env.wasm.numThreads = 1;
    return loadEntailer(ort as unknown as Ort, readFileSync(join(nliDir, 'model-int8.onnx')), vocab(), read('nli.json').entailment);
  };

  it('tokenizes exactly like the Hugging Face Unigram tokenizer, single texts and (line, requirement) pairs', () => {
    const v = vocab();
    const ref = read('tokens.json') as Record<string, number[]>;
    expect(Object.keys(ref).length).toBeGreaterThan(100);
    for (const [text, ids] of Object.entries(ref)) expect(encodeUnigram(text, v), text).toEqual(ids);
    for (const [req, line, ids] of read('pairs-tokens.json') as Array<[string, string, number[]]>) expect(encodeUnigram(line, v, req)).toEqual(ids);
  });

  it('scores pairs exactly like the build-time scores the page calibrates on (same runtime, one pair at a time)', async () => {
    const e = await load();
    const scores = read('eval-scores.json') as Record<string, number>;
    const some = Object.entries(scores).slice(0, 12).map(([k, s]) => [...k.split('\u0000'), s] as [string, string, number]);
    const got = await e.score(some.map(([r, l]) => [r, l]));
    got.forEach((p, i) => expect(Math.abs(p - some[i]![2])).toBeLessThan(1e-5));
  }, 120_000);

  it('ranks proof above look-alikes and near misses far better than MiniLM; its calls count only if they clear the precision bar', () => {
    const scores = read('eval-scores.json') as Record<string, number>;
    const m = trainMatcher((a, b) => scores[`${a}\u0000${b}`], undefined, 'entailment');
    const used = m.models.find((x) => x.used)!.metrics;
    // Held out it doesn't clear the bar (about 1 in 5 "met" calls right), so it suggests: a better suggester, not a decider.
    expect(m.informative).toBe(used.precision >= MIN_PRECISION && used.aucLo > 0.5);
    expect(used.top1).toBeGreaterThan(0.5);
    expect(used.byKind.lookalike).toBeGreaterThan(0.6);
    expect(used.byKind.near).toBeGreaterThan(0.6);
    expect(m.falseNo).toBeCloseTo(1 - used.recall, 9);
  });

  it('runs every persona mission with entailment on a MiniLM shortlist, with the same safety outcomes', async () => {
    (ort as unknown as { env: { wasm: { numThreads: number } } }).env.wasm.numThreads = 1;
    const emb = await loadEmbedder(ort as unknown as Ort, readFileSync(join(dir, 'minilm-int8.onnx')), parseVocab(readFileSync(join(dir, 'vocab.txt'), 'utf8')));
    const e = await load();
    const evalScores = read('eval-scores.json') as Record<string, number>;
    for (const p of PERSONAS) {
      const j = { ...SAMPLE_JOBS.find((x) => x.persona === p.id)!, posted: '2026-12-09', url: '' };
      const cfg = configFromSetup(p.setup);
      const texts = textsToEmbed(j, cfg.master);
      const vs = await emb.embed(texts);
      const base = similarity(new Map(texts.map((t, i) => [t, vs[i]!])));
      const { reqs, units } = evidenceTexts(j, cfg.master);
      const pairs = shortlist(base, reqs, units);
      expect(pairs.length).toBe(reqs.length * Math.min(SHORTLIST, units.length));
      const s = await e.score(pairs);
      const sem = entailmentSimilarity(base, new Map(pairs.map(([r, u], i) => [`${r}\u0000${u}`, s[i]!])), evalScores, new Set(texts));
      const m = runMission(j, { master: cfg.master, titles: p.setup.targets.titles, years: p.setup.experienceYears, config: cfg, fictional: true, states: [p.setup.location.state] }, { today: '2026-12-11', sem, engine: 'nli' });
      expect(m.engine).toBe('nli');
      expect(m.coverage!.byModel).toBe(m.matcher.informative);
      // When its calls count, a proven requirement cites a line the entailment model actually read.
      if (m.matcher.informative) for (const pr of m.evidence.pairs.filter((x) => x.call === 'yes' && !x.listed)) {
        expect(pairs.some(([r, u]) => r === m.evidence.reqs[pr.req]!.text && u === m.evidence.units[pr.unit!]!.text)).toBe(true);
      }
      expect(m.violations).toEqual([]);
      expect(m.verified).toBe(m.provenance.length);
      expect(m.agents.find((a) => a.id === 'pilot')!.lines.at(-1)).toMatchObject({ kind: 'stop', text: expect.stringContaining('Submit: not pressed') });
    }
  }, 300_000);
});
