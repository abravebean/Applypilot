/**
 * What a build ships for the on-device model, written into the page and worker scripts at build time: the model
 * card, and the SHA-256 of every file the model needs (checked before each file is used).
 */
/** `runtimeBytes`: the ONNX Runtime files' size, for the download estimate. */
export interface ModelCard {
  name: string; license: string; source: string; bytes: number; runtimeBytes: number; worstCosineVsFp32: number; sha256: Record<string, string>;
  /** The entailment model, when the build has it: served in parts (each hashed), reassembled and hashed whole. */
  nli?: NliCard;
}
export interface NliCard { name: string; license: string; source: string; bytes: number; parts: string[]; sha256: string; entailment: number }

/** The int8 model scripts/fetch-model.py builds (it is deterministic); the build refuses any other file. */
export const MINILM_INT8_SHA256 = 'abf8f6288439f191eaf877442c6ea0d743a8c7a0b9da61f63f412b2715ae7578';

/** The tokenizer vocabulary that ships with that model (from the same pinned source archive). */
export const MINILM_VOCAB_SHA256 = '07eced375cec144d27c900241f3e339478dec958f92fddbc551f295c992038a3';
/** nli-deberta-v3-small int8 (Xenova export at a pinned revision; scripts/fetch-nli.py); the build refuses any other file. */
export const NLI_SHA256 = '4edae6adf6ef735d3983a052113e8a235da2e9ac6a6cadf33f3fc088117e6051';
