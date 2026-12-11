"""
Builds the on-device sentence model for Mission control (/lab/), for the site build to copy into dist/models/minilm/.

  python3 apps/web/scripts/fetch-model.py [--out apps/web/.model]

Source: sentence-transformers/all-MiniLM-L6-v2 (Apache-2.0), exported to ONNX and published by Chroma at a
fixed address; the archive is checked against the SHA-256 that Chroma's own client pins before anything is
read from it. It is then quantized to int8 (MatMul and Gather weights, per channel: 90 MB -> 23 MB), and the
result must embed reference sentences within 0.98 cosine of the full-precision model, or the script fails.
Needs: pip install onnxruntime==1.29.0 onnx==1.23.2 numpy==2.5.3 tokenizers==0.23.3
"""
import hashlib, json, shutil, sys, tarfile, tempfile, urllib.request
from pathlib import Path

URL = "https://chroma-onnx-models.s3.amazonaws.com/all-MiniLM-L6-v2/onnx.tar.gz"
INT8_SHA256 = "abf8f6288439f191eaf877442c6ea0d743a8c7a0b9da61f63f412b2715ae7578"  # must equal MINILM_INT8_SHA256 in src/lab/embed/card.ts
VOCAB_SHA256 = "07eced375cec144d27c900241f3e339478dec958f92fddbc551f295c992038a3"  # must equal MINILM_VOCAB_SHA256
SHA256 = "913d7300ceae3b2dbc2c50d1de4baacab4be7b9380491c27fab7418616a16ec3"  # chromadb ONNXMiniLM_L6_V2._MODEL_SHA256
CHECK = [
    "Train and ship ranking models in Python with PyTorch",
    "Wrote Python and pandas scripts that flag late shipments a day early",
    "Active Texas RN license",
    "Mentored 4 engineers and ran the weekly architecture review",
]

TOKEN_CHECK = [
    "Kubernetes, Terraform & CI/CD (AWS)", "Résumé naïve café — façade", "p95 latency 820ms→140ms", "C++/C# .NET; Node.js@18",
    "ICU RN, BLS/ACLS, CCRN", "don't won't can't", "日本語のテキスト", "e-mail: first.last@example.com", "\tTabs\nand  spaces ",
    "unbelievably antidisestablishmentarianism", "A/B-tested 3x faster (±2%)", "🚀 shipped", "",
]

def main() -> None:
    out = Path(sys.argv[sys.argv.index("--out") + 1] if "--out" in sys.argv else Path(__file__).parent.parent / ".model")
    if (out / "model.json").exists():
        print(f"{out} already built"); return
    import numpy as np, onnxruntime as rt
    from onnxruntime.quantization import QuantType, quantize_dynamic
    from tokenizers import Tokenizer
    with tempfile.TemporaryDirectory() as tmp:
        tgz = Path(tmp) / "onnx.tar.gz"
        with urllib.request.urlopen(URL, timeout=120) as r, open(tgz, "wb") as f:
            shutil.copyfileobj(r, f)
        got = hashlib.sha256(tgz.read_bytes()).hexdigest()
        if got != SHA256:
            sys.exit(f"model archive hash {got} != pinned {SHA256}")
        with tarfile.open(tgz) as t:
            for name in ("onnx/model.onnx", "onnx/vocab.txt", "onnx/tokenizer.json"):
                t.extract(t.getmember(name), tmp, filter="data")
        src = Path(tmp) / "onnx"
        # Everything is built in a scratch folder and moved into place only after every check passes, so a
        # failed run never leaves a half-built model behind (for the build, or for the CI cache, to pick up).
        stage = Path(tmp) / "out"; stage.mkdir()
        q = stage / "minilm-int8.onnx"
        quantize_dynamic(str(src / "model.onnx"), str(q), weight_type=QuantType.QInt8, per_channel=True, op_types_to_quantize=["MatMul", "Gather"])
        shutil.copy(src / "vocab.txt", stage / "vocab.txt")
        tok = Tokenizer.from_file(str(src / "tokenizer.json")); tok.no_padding()
        def emb(path: Path, text: str):
            ids = np.array([tok.encode(text).ids], dtype=np.int64)
            h = rt.InferenceSession(str(path)).run(None, {"input_ids": ids, "attention_mask": np.ones_like(ids), "token_type_ids": np.zeros_like(ids)})[0][0].mean(0)
            return h / np.linalg.norm(h)
        worst = min(float(emb(src / "model.onnx", s) @ emb(q, s)) for s in CHECK)
        if worst < 0.98:
            sys.exit(f"int8 model drifted from full precision (worst cosine {worst:.4f})")
        # Reference token ids from the Hugging Face tokenizer, so the site's own tokenizer can be tested against it.
        (stage / "tokens.json").write_text(json.dumps({t: tok.encode(t).ids for t in CHECK + TOKEN_CHECK}, ensure_ascii=False))
        if hashlib.sha256((stage / "vocab.txt").read_bytes()).hexdigest() != VOCAB_SHA256:
            sys.exit("vocab.txt does not match the pinned vocabulary")
        if hashlib.sha256(q.read_bytes()).hexdigest() != INT8_SHA256:
            sys.exit(f"int8 model hash {hashlib.sha256(q.read_bytes()).hexdigest()} != pinned {INT8_SHA256} (did a tool version change?)")
        meta = {"name": "all-MiniLM-L6-v2 (int8)", "license": "Apache-2.0", "source": URL, "sourceSha256": SHA256,
            "sha256": hashlib.sha256(q.read_bytes()).hexdigest(), "bytes": q.stat().st_size, "worstCosineVsFp32": round(worst, 4)}
        (stage / "model.json").write_text(json.dumps(meta, indent=1))
        if out.exists():
            shutil.rmtree(out)
        out.parent.mkdir(parents=True, exist_ok=True)
        shutil.move(str(stage), str(out))
    print(json.dumps(meta))

if __name__ == "__main__":
    main()
