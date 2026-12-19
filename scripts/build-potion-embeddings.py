"""
Converts minishlab/potion-base-2M (MIT) into the files react/src/semantic-search/semantic-search.ts loads:
per-token float32 scales followed by an int8 embedding table, and the vocab one token per line.
"""

import json
import struct
import urllib.request

import numpy as np

OUT_DIR = "react/src/semantic-search"


def fetch(name):
    url = f"https://huggingface.co/minishlab/potion-base-2M/resolve/main/{name}"
    with urllib.request.urlopen(url) as response:
        return response.read()


def main():
    weights = fetch("model.safetensors")
    (header_len,) = struct.unpack("<Q", weights[:8])
    header = json.loads(weights[8 : 8 + header_len])
    rows, dim = header["embeddings"]["shape"]
    start, end = header["embeddings"]["data_offsets"]
    table = np.frombuffer(
        weights[8 + header_len + start : 8 + header_len + end], dtype="<f4"
    ).reshape(rows, dim)

    scales = np.abs(table).max(axis=1) / 127
    scales[scales == 0] = 1
    quantized = np.round(table / scales[:, None]).astype(np.int8)
    with open(f"{OUT_DIR}/potion-base-2M.bin", "wb") as out:
        out.write(scales.astype("<f4").tobytes())
        out.write(quantized.tobytes())

    vocab = json.loads(fetch("tokenizer.json"))["model"]["vocab"]
    tokens = sorted(vocab, key=vocab.get)
    assert [vocab[token] for token in tokens] == list(range(rows))
    assert not any("\n" in token for token in tokens)
    with open(f"{OUT_DIR}/potion-base-2M-vocab.txt", "w") as out:
        out.write("\n".join(tokens))


if __name__ == "__main__":
    main()
