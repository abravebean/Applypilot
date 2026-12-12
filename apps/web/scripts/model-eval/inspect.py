"""Prints what a browser port of the chosen model needs: tokenizer pipeline, labels, inputs, and CPU speed per pair."""
import json, time, numpy as np, onnxruntime as rt
from huggingface_hub import hf_hub_download
from tokenizers import Tokenizer
repo = "Xenova/nli-deberta-v3-small"
t = json.load(open(hf_hub_download(repo, "tokenizer.json")))
print("NORMALIZER", json.dumps(t.get("normalizer"))[:600])
print("PRETOK", json.dumps(t.get("pre_tokenizer"))[:400])
print("POSTPROC", json.dumps(t.get("post_processor"))[:600])
print("DECODER", json.dumps(t.get("decoder"))[:200])
m = t["model"]; print("MODEL", m["type"], len(m["vocab"]), {k: v for k, v in m.items() if k != "vocab"})
print("CONFIG", json.dumps(json.load(open(hf_hub_download(repo, "config.json"))).get("id2label")))
sess = rt.InferenceSession(hf_hub_download(repo, "onnx/model_quantized.onnx"), sess_options=(lambda o: (setattr(o, "intra_op_num_threads", 1), o)[1])(rt.SessionOptions()))
print("INPUTS", [(i.name, i.shape) for i in sess.get_inputs()])
tok = Tokenizer.from_file(hf_hub_download(repo, "tokenizer.json"))
enc = tok.encode("Ran the on-call rotation for 8 services and led a blameless review after every outage.", "Experience running an on-call rotation and outage reviews")
print("IDS", enc.ids)
f = {"input_ids": np.array([enc.ids]), "attention_mask": np.array([enc.attention_mask])}
if any(i.name == "token_type_ids" for i in sess.get_inputs()): f["token_type_ids"] = np.array([enc.type_ids])
sess.run(None, f); t0 = time.time()
for _ in range(20): sess.run(None, f)
print("MS_PER_PAIR_1THREAD", (time.time() - t0) / 20 * 1000)
