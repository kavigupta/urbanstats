"""
Converts minishlab/potion-base-2M (MIT) into the files react/src/semantic-search/semantic-search.ts loads:
per-token uint8 scales followed by a 4-bit embedding table, and the vocab one token per line.
"""

import json
import struct
import urllib.request

import numpy as np

OUT_DIR = "react/src/semantic-search"
# [PAD], [UNK], [CLS], [SEP], [MASK]
SPECIAL_TOKENS = range(5)


def fetch(name):
    url = f"https://huggingface.co/minishlab/potion-base-2M/resolve/main/{name}"
    with urllib.request.urlopen(url) as response:
        return response.read()


def quantize(table):
    """Rounds each row to integers in [-7, 7], times whichever scale fits that row best."""
    best_error = np.ones(len(table)) * np.inf
    best_quantized = np.zeros(table.shape)
    best_scales = np.zeros(len(table))
    for clip in np.linspace(0.35, 1, 14):
        steps = np.abs(table).max(axis=1, keepdims=True) * clip / 7
        quantized = np.clip(np.round(table / steps), -7, 7)
        scales = (quantized * table).sum(axis=1) / (quantized**2).sum(axis=1)
        error = ((table - quantized * scales[:, None]) ** 2).sum(axis=1)
        better = error < best_error
        best_error[better] = error[better]
        best_quantized[better] = quantized[better]
        best_scales[better] = scales[better]
    return best_quantized.astype(np.int8), best_scales


def main():
    weights = fetch("model.safetensors")
    (header_len,) = struct.unpack("<Q", weights[:8])
    header = json.loads(weights[8 : 8 + header_len])
    rows, dim = header["embeddings"]["shape"]
    start, end = header["embeddings"]["data_offsets"]
    table = np.frombuffer(
        weights[8 + header_len + start : 8 + header_len + end], dtype="<f4"
    ).reshape(rows, dim)

    vocab = json.loads(fetch("tokenizer.json"))["model"]["vocab"]
    tokens = sorted(vocab, key=vocab.get)
    assert [vocab[token] for token in tokens] == list(range(rows))
    # Search folds accents, and the only other symbol in statistic names is the degree sign
    kept = [
        i
        for i, token in enumerate(tokens)
        if i not in SPECIAL_TOKENS and (token.isascii() or "°" in token)
    ]
    tokens = [tokens[i] for i in kept]
    assert not any("\n" in token for token in tokens)

    quantized, scales = quantize(table[kept].astype(np.float64))
    nibbles = (quantized + 8).astype(np.uint8)
    with open(f"{OUT_DIR}/potion-base-2M.bin", "wb") as out:
        # Embeddings are normalized, so only the scales' ratios matter
        out.write(np.round(scales / scales.max() * 255).astype(np.uint8).tobytes())
        out.write((nibbles[:, ::2] | nibbles[:, 1::2] << 4).tobytes())

    with open(f"{OUT_DIR}/potion-base-2M-vocab.txt", "w") as out:
        out.write("\n".join(tokens))


if __name__ == "__main__":
    main()
