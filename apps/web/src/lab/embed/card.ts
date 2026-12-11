/**
 * What a build ships for the on-device model, written into the page and worker scripts at build time: the model
 * card, and the SHA-256 of every file the model needs (checked before each file is used).
 */
/** `runtimeBytes`: the ONNX Runtime files' size, for the download estimate. */
export interface ModelCard { name: string; license: string; source: string; bytes: number; runtimeBytes: number; worstCosineVsFp32: number; sha256: Record<string, string> }

/** The int8 model scripts/fetch-model.py builds (it is deterministic); the build refuses any other file. */
export const MINILM_INT8_SHA256 = 'abf8f6288439f191eaf877442c6ea0d743a8c7a0b9da61f63f412b2715ae7578';

/** The tokenizer vocabulary that ships with that model (from the same pinned source archive). */
export const MINILM_VOCAB_SHA256 = '07eced375cec144d27c900241f3e339478dec958f92fddbc551f295c992038a3';
