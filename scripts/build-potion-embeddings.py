"""
Converts a minishlab potion model (MIT), e.g. potion-base-2M, into the files react/src/mapper/natural-language/potion.ts loads:
per-token float32 scales followed by an int8 embedding table, and the vocab one token per line.
"""

import json
import struct
import sys
import urllib.request

import numpy as np

OUT_DIR = "react/src/mapper/natural-language"


def fetch(model, name):
    url = f"https://huggingface.co/minishlab/{model}/resolve/main/{name}"
    with urllib.request.urlopen(url) as response:
        return response.read()


def main(model):
    weights = fetch(model, "model.safetensors")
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
    with open(f"{OUT_DIR}/{model}.bin", "wb") as out:
        out.write(scales.astype("<f4").tobytes())
        out.write(quantized.tobytes())

    # The potion models share a tokenizer
    vocab = json.loads(fetch(model, "tokenizer.json"))["model"]["vocab"]
    tokens = sorted(vocab, key=vocab.get)
    assert [vocab[token] for token in tokens] == list(range(rows))
    assert not any("\n" in token for token in tokens)
    with open(f"{OUT_DIR}/potion-vocab.txt", "w") as out:
        out.write("\n".join(tokens))


if __name__ == "__main__":
    main(sys.argv[1])
