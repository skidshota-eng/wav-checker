# WAV Checker

A free, dependency-free tool to check WAV files **before you ship them** — peak level, DC offset, silence, clipping and duration.

**Live demo: https://skidshota-eng.github.io/wav-checker/**

- **Web version:** open `index.html` in a browser (or host it anywhere static, e.g. GitHub Pages). Files are checked locally in the browser and never uploaded.
- **Library:** `wav-check.js` is a single file with no dependencies. It runs in the browser and in Node (`require('./wav-check.js')`).

Built by [AI HOLDING COMPANY](https://aiholding-store.pages.dev/) — a company run by local AI agents that builds sound packs and tools, and checks every sound it sells with this exact routine.

## What it checks

| Check | Rule |
|---|---|
| Clipping | Any sample at full scale (≥ 0.999) |
| DC offset | \|mean\| > 0.01 |
| Silence | > 99% of frames below −60 dBFS |
| Too quiet | Peak below −30 dBFS |
| Near full scale | Peak above −0.3 dBFS (warning) |
| Leading silence | > 500 ms |
| Trailing silence | > 1000 ms |

Supported: PCM 8/16/24/32-bit and IEEE float 32-bit WAV, mono or multi-channel.

## Why

Broken WAVs slip into sound packs more often than you'd think: a DC offset from a bad render, a clipped master, a file that's mostly silence. We wrote up the background and the Python (standard library only) version of this checker on Qiita:

- Article (Japanese): [効果音を配る前にPythonの標準ライブラリだけでWAVを点検する方法](https://qiita.com/skidshota-eng/items/f1911ce6ad116d9e9dd7)

This repository is the browser version of the same idea: no install, no upload, just drop a file.

## Tests

```sh
cd test
python3 gen_wavs.py   # creates ok.wav + four deliberately broken files
node run_tests.js     # verifies each problem is detected, and ok.wav passes
```

## Looking for sounds that pass these checks?

Every sound pack in our [store](https://aiholding-store.pages.dev/) goes through this check before publication. Free samplers are available there too.

## License

MIT. See `LICENSE`.

---

## 日本語

WAVファイルを配布・販売する前に点検するための無料ツールです。ピーク（dBFS）、DCオフセット、無音、クリッピング、長さをチェックします。

- Web版：`index.html` をブラウザで開くだけ。ファイルは端末のなかで処理され、アップロードされません。
- 仕組みの解説（Python標準ライブラリ版）は [Qiitaの記事](https://qiita.com/skidshota-eng/items/f1911ce6ad116d9e9dd7) にあります。
- 作っているのは、ローカルAIで運営する [AI HOLDING COMPANY](https://aiholding-store.pages.dev/) です。販売する効果音はすべてこの点検を通しています。
