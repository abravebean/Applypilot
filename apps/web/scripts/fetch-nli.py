"""
Fetches the on-device entailment model for Mission control (/lab/): cross-encoder/nli-deberta-v3-small (Apache-2.0),
as the int8 ONNX export published at Xenova/nli-deberta-v3-small, pinned by revision and SHA-256.

  python3 apps/web/scripts/fetch-nli.py <pairs.json> [--out apps/web/.model-nli] [--print]

It reads whether a resume line (premise) entails a requirement (hypothesis). Writes into --out, only after every
check passes: model-int8.onnx, unigram.json (the tokenizer's pieces and scores), tokens.json (reference token ids
from the Hugging Face tokenizer, to test the site's tokenizer against), eval-scores.json (entailment probability of
each labelled pair from Python's runtime; scripts/model-eval/nli-eval-scores.ts then rewrites it with ONNX Runtime Web,
the page's runtime) and nli.json (the card).
Needs: pip install onnxruntime==1.20.1 tokenizers==0.21.0 numpy==2.2.1 huggingface_hub==0.27.1
"""
import hashlib, json, shutil, sys, tempfile
from pathlib import Path

REPO = "Xenova/nli-deberta-v3-small"
REVISION = "6bc2a55c7c0f7e2bc68de60bb248e523e2612abb"  # pinned commit of REPO
MODEL_SHA256 = "4edae6adf6ef735d3983a052113e8a235da2e9ac6a6cadf33f3fc088117e6051"  # onnx/model_quantized.onnx; must equal NLI_SHA256 in src/lab/embed/card.ts
TOKENIZER_SHA256 = "a86f883318afa11c8c10466f1bf4efaeb6ded28a52cbe57217a8fa0d0a2a87df"  # tokenizer.json
TOKEN_CHECK = [
    "Kubernetes, Terraform & CI/CD (AWS)", "Résumé naïve café — façade", "p95 latency 820ms→140ms", "C++/C# .NET; Node.js@18",
    "ICU RN, BLS/ACLS, CCRN", "don't won't can't", "日本語のテキスト", "e-mail: first.last@example.com", "\tTabs\nand  spaces ",
    "unbelievably antidisestablishmentarianism", "A/B-tested 3x faster (±2%)", "🚀 shipped", "", "Ran the on-call rotation for 8 services.",
    "Ｆｕｌｌｗｉｄｔｈ ＡＢＣ １２３", "ﬁne ligatures", "x²", "Ⅻ", "  leading and trailing  ",
]

def sha(p: Path) -> str:
    return hashlib.sha256(p.read_bytes()).hexdigest()

def main() -> None:
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    out = Path(sys.argv[sys.argv.index("--out") + 1] if "--out" in sys.argv else Path(__file__).parent.parent / ".model-nli")
    if "--out" in sys.argv: args.remove(str(out))
    if (out / "nli.json").exists():
        print(f"{out} already built"); return
    import numpy as np, onnxruntime as rt
    from huggingface_hub import HfApi, hf_hub_download
    from tokenizers import Tokenizer
    rev = REVISION or HfApi().model_info(REPO).sha
    model = Path(hf_hub_download(REPO, "onnx/model_quantized.onnx", revision=rev))
    tokf = Path(hf_hub_download(REPO, "tokenizer.json", revision=rev))
    cfg = json.loads(Path(hf_hub_download(REPO, "config.json", revision=rev)).read_text())
    if "--print" in sys.argv:
        print(f'REVISION = "{rev}"\nMODEL_SHA256 = "{sha(model)}"\nTOKENIZER_SHA256 = "{sha(tokf)}"\nBYTES = {model.stat().st_size}'); return
    if (rev, sha(model), sha(tokf)) != (REVISION, MODEL_SHA256, TOKENIZER_SHA256):
        sys.exit(f"pinned files changed: {rev} {sha(model)} {sha(tokf)}")
    ent = next(int(k) for k, v in cfg["id2label"].items() if v.lower() == "entailment")
    tj = json.loads(tokf.read_text())
    assert tj["model"]["type"] == "Unigram"
    tok = Tokenizer.from_file(str(tokf)); tok.no_padding()
    sess = rt.InferenceSession(str(model))
    def entail(batch):
        enc = [tok.encode(b, a) for a, b in batch]  # premise = line, hypothesis = requirement
        n = max(len(e.ids) for e in enc)
        ids = np.array([e.ids + [0] * (n - len(e.ids)) for e in enc], dtype=np.int64)
        mask = np.array([[1] * len(e.ids) + [0] * (n - len(e.ids)) for e in enc], dtype=np.int64)
        lo = sess.run(None, {"input_ids": ids, "attention_mask": mask})[0]
        e = np.exp(lo - lo.max(1, keepdims=True)); return (e / e.sum(1, keepdims=True))[:, ent]
    pairs = json.loads(Path(args[0]).read_text())
    scores = {}
    # One pair at a time: the int8 model quantizes activations dynamically over the whole batch, so padding and batch
    # mates would change a pair's score. The page scores one pair at a time too.
    for a, b in pairs: scores[a + "\u0000" + b] = float(entail([(a, b)])[0])
    texts = sorted({t for p in pairs for t in p}) + TOKEN_CHECK
    with tempfile.TemporaryDirectory() as tmp:
        stage = Path(tmp) / "out"; stage.mkdir()
        shutil.copy(model, stage / "model-int8.onnx")
        (stage / "unigram.json").write_text(json.dumps({"unk": tj["model"]["unk_id"], "pieces": tj["model"]["vocab"]}, ensure_ascii=False, separators=(",", ":")))
        (stage / "tokens.json").write_text(json.dumps({t: tok.encode(t).ids for t in texts}, ensure_ascii=False))
        (stage / "pairs-tokens.json").write_text(json.dumps([[a, b, tok.encode(b, a).ids] for a, b in pairs[:12]], ensure_ascii=False))
        (stage / "eval-scores.json").write_text(json.dumps(scores))
        (stage / "nli.json").write_text(json.dumps({"name": "nli-deberta-v3-small (int8)", "license": "Apache-2.0", "source": f"https://huggingface.co/{REPO}/tree/{rev}", "bytes": model.stat().st_size, "entailment": ent}))
        out.parent.mkdir(parents=True, exist_ok=True)
        if out.exists(): shutil.rmtree(out)
        shutil.move(str(stage), str(out))
    print(f"built {out}")

if __name__ == "__main__":
    main()
