"""Scores the lab's labelled pairs with candidate on-device models (int8 ONNX exports), for comparison on the same folds.

Usage: python score.py pairs.json outdir
Writes outdir/<name>.json: {"<req>\\u0000<line>": score in 0..1}. Model files come from the Hugging Face hub (public, free).
"""
import json, sys, os, numpy as np, onnxruntime as rt
from huggingface_hub import hf_hub_download
from tokenizers import Tokenizer

pairs = json.load(open(sys.argv[1])); out = sys.argv[2]; os.makedirs(out, exist_ok=True)
CANDIDATES = [
    # name, repo, onnx file, kind, query prefix
    ("multi-qa-minilm", "Xenova/multi-qa-MiniLM-L6-cos-v1", "onnx/model_quantized.onnx", "bi", ""),
    ("bge-small", "Xenova/bge-small-en-v1.5", "onnx/model_quantized.onnx", "bi-cls", "Represent this sentence for searching relevant passages: "),
    ("msmarco-ce", "Xenova/ms-marco-MiniLM-L-6-v2", "onnx/model_quantized.onnx", "ce", ""),
    ("nli-deberta-xsmall", "Xenova/nli-deberta-v3-xsmall", "onnx/model_quantized.onnx", "nli", ""),
    ("all-minilm", "Xenova/all-MiniLM-L6-v2", "onnx/model_quantized.onnx", "bi", ""),
    ("nli-deberta-small", "Xenova/nli-deberta-v3-small", "onnx/model_quantized.onnx", "nli", ""),
    ("distilbert-mnli", "Xenova/distilbert-base-uncased-mnli", "onnx/model_quantized.onnx", "nli", ""),
    ("mobilebert-mnli", "Xenova/mobilebert-uncased-mnli", "onnx/model_quantized.onnx", "nli", ""),
    ("xtremedistil-zeroshot", "MoritzLaurer/xtremedistil-l6-h256-zeroshot-v1.1-all-33", "onnx/model_quantized.onnx", "nli", ""),
    ("deberta-xsmall-zeroshot", "MoritzLaurer/deberta-v3-xsmall-zeroshot-v1.1-all-33", "onnx/model_quantized.onnx", "nli", ""),
]

def feed(sess, enc):
    ids = np.array([e.ids for e in enc], dtype=np.int64)
    mask = np.array([e.attention_mask for e in enc], dtype=np.int64)
    f = {"input_ids": ids, "attention_mask": mask}
    names = {i.name for i in sess.get_inputs()}
    if "token_type_ids" in names: f["token_type_ids"] = np.array([e.type_ids for e in enc], dtype=np.int64)
    return {k: v for k, v in f.items() if k in names}, mask

for name, repo, onnx, kind, prefix in CANDIDATES:
    try:
        path = hf_hub_download(repo, onnx); tok = Tokenizer.from_file(hf_hub_download(repo, "tokenizer.json"))
        cfg = json.load(open(hf_hub_download(repo, "config.json")))
        tok.enable_padding(); tok.enable_truncation(256)
        sess = rt.InferenceSession(path)
        scores = {}
        if kind.startswith("bi"):
            texts = sorted({prefix + a for a, _ in pairs} | {b for _, b in pairs})
            vec = {}
            for i in range(0, len(texts), 32):
                chunk = texts[i:i + 32]; enc = tok.encode_batch(chunk); f, mask = feed(sess, enc)
                h = sess.run(None, f)[0]
                v = h[:, 0] if kind == "bi-cls" else (h * mask[..., None]).sum(1) / mask.sum(1, keepdims=True)
                v = v / np.linalg.norm(v, axis=1, keepdims=True)
                for t, x in zip(chunk, v): vec[t] = x
            for a, b in pairs: scores[a + "\u0000" + b] = float((vec[prefix + a] @ vec[b] + 1) / 2)
        else:
            id2 = {int(k): v.lower() for k, v in cfg.get("id2label", {}).items()}
            ent = next((k for k, v in id2.items() if "entail" in v), None)
            for i in range(0, len(pairs), 1):
                chunk = pairs[i:i + 1]  # one pair at a time: dynamic int8 quantization depends on batch mates
                # Cross-encoder: (query = requirement, passage = line). NLI: premise = line, hypothesis = requirement.
                enc = tok.encode_batch([(a, b) if kind == "ce" else (b, a) for a, b in chunk]); f, _ = feed(sess, enc)
                logits = sess.run(None, f)[0]
                if kind == "ce": p = 1 / (1 + np.exp(-logits[:, 0]))
                else:
                    e = np.exp(logits - logits.max(1, keepdims=True)); p = (e / e.sum(1, keepdims=True))[:, ent]
                for (a, b), x in zip(chunk, p): scores[a + "\u0000" + b] = float(x)
        json.dump({"name": name, "repo": repo, "file": onnx, "bytes": os.path.getsize(path), "scores": scores}, open(f"{out}/{name}.json", "w"))
        print(f"ok {name} {os.path.getsize(path)/1e6:.1f} MB")
    except Exception as ex:
        print(f"skip {name}: {ex}")
