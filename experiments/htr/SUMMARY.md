# HTR sweep — exhaustive result (12/11/2026)

Question: can any available tool transcribe 1930s Italian civil-register hands
as well as Claude? Answer: **no — but preprocessing closes about half the gap.**

Ground truth = Claude's readings of two acts:
- **1930** — Linguaglossa Morti 1930, atto 84 (our Egidio)
- **1934** — Linguaglossa Morti 1934, atto 4 (young Egidio, S. Cristina d'Aspromonte copy)

Score = **critical fields** (atto, anno, eta, padre, madre, coniuge — the ones that
decide identity) and **all fields**, plus character-bigram similarity (dice).

## Winner

| | fields | critical |
|---|---|---|
| **flash · thinking off · structured · grayscale+threshold** | 65% | **67%** |
| flash · off · structured · full page | 60% | 50% |
| Claude (ground truth) | 100% | 100% |

## What each lever did

**Thinking — worse, always.** off 65% → 1k 45% → 8k 20% → 24k 20%. Higher
budgets make the model truncate instead of reason. Hypothesis dead.

**Prompt — structured wins, ceiling reached.** structured 60% > targeted 50% >
fewshot 50% > english 45% > naive 45% > json 35%. None of the six cracks the
1934 act (best 28%, most ≤17%).

**Preprocessing — the real lever.** grayscale+threshold lifted critical accuracy
33% → 67% on 1930. Tiles (2×2, 3×3, 4×4) raise dice (more text produced) but
*not* accuracy — the model loses page context needed to pick the right act.
Upscale 2× ≈ full page. **The ceiling is what the model can see, not how it's asked.**

**Model — unavailable.** `gemini-2.5-pro` and all `3.x`/`3.5`/`3.8` models return
HTTP 404 ("no longer available to new users") on every key in `.local/gemini_api_key.txt`,
though `models.list` advertises 2.5-pro. `flash-lite` ≤ `flash`.

**Kraken (local, free) — runs, wrong model.** The chain works now
(`binarize` → `segment ocr` in one command; splitting it fails). McCATMuS produces
noise on this hand — it is a modern-print model. Needs an Italian civil-register
HTR model.

## Failure modes worth knowing

- **Stable hallucinations**: the spouse came back as "Gioi Colletta" in two
  separate runs on the 1930 act. Not noise — a reproducible error.
- **Invented acts**: 1931 "Emmi Egidio atto 42" and 1934 "atto 53 / New York /
  Michele" — the page contained neither. Never accept an unsourced Gemini reading.
- **1934 is structurally hard**: a transcription inside a transcription (Linguaglossa
  copying S. Cristina's act). Every prompt failed it.
- **Quota**: free tier 429s under this load. Stage D (3-sample variance check)
  completed only 1 of 6 calls — **consistency is confirmed, variance is not measured.**

## Recommendation

1. **Claude stays the transcriber.** Gemini is a lead-finder at best.
2. If Gemini must be used, use the measured best config and treat it as a draft:
   `gemini-2.5-flash`, thinking off, structured prompt, grayscale+threshold input.
3. **Re-run when a key with 2.5-pro or 3.x access appears** — that is the only
   untested path to parity, and it is blocked by account tier, not by method.
4. Worth one more experiment when quota allows: adaptive threshold (cv2
   `adaptiveThreshold`) instead of the fixed >150 cutoff, and unsharp masking.

## Reproduce

```
node scripts/htr-sweep.mjs --stage A     # model x thinking
node scripts/htr-sweep.mjs --stage B     # prompt style
node scripts/htr-sweep.mjs --stage C     # image preprocessing
node scripts/htr-sweep.mjs --stage D --image-mode graybin --samples 3
node scripts/htr-sweep.mjs --plan        # matrix + call count only
```
Raw results: `experiments/htr/sweep-*.json` / `.md`. Image cache: `$TMPDIR/htr-cache`.