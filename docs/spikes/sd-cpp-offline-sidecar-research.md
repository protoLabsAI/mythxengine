# Research: stable-diffusion.cpp Offline Sidecar (Phase 3)

Follows up on the open questions in `tauri-pixelgen-spike.md` § "Future: v2 Offline Sidecar".
Investigated 2026-03-31.

---

## 1. SDXL Lightning LoRA — Status in stable-diffusion.cpp

### Short answer: Use the 4-step checkpoint, skip the LoRA variant.

**Support status:** SDXL Lightning is confirmed working in sd.cpp (Issue #198 closed as fixed by
maintainer). The 4-step and 2-step full checkpoint variants work correctly. The 8-step LoRA variant
also works but requires care around quantization (see below). The 1-step model is unsupported
(`prediction_type="sample"` scheduler not implemented).

### LoRA fusion with GGUF

sd.cpp selects LoRA application mode automatically:

- **`immediately`** (default on non-quantized base) — merges LoRA into model weights in RAM at load.
  Effectively a fused checkpoint before inference begins.
- **`at_runtime`** — auto-selected when the base model has any GGUF-quantized parameters. LoRA
  applied per inference pass. Quality degrades noticeably below Q8.

**Implication:** The LoRA + GGUF combination is viable at Q8 base but not great at Q4/Q5. Since
we want the ~3GB size target, the checkpoint path is cleaner.

### Recommended settings (4-step checkpoint)

```bash
./sd -m sdxl_lightning_4step.safetensors \
     --cfg-scale 1 \
     --steps 4 \
     -H 1024 -W 1024 \
     -s -1 -v -o output.png
```

`--cfg-scale 1` is critical — default value (7) produces broken output.

### GGUF sizes (4-step checkpoint, mzwing/SDXL-Lightning-GGUF)

| Quant       | Size        | Notes                        |
| ----------- | ----------- | ---------------------------- |
| Q8_0        | ~4.1 GB     | Best quality                 |
| Q5_0 / Q5_1 | ~3.0–3.2 GB | **Recommended sweet spot**   |
| Q4_0 / Q4_1 | ~2.6–2.8 GB | Acceptable, community-tested |

The mzwing GGUF builds have the fp16-fix VAE baked in — no separate `--vae` flag needed.

### Known gaps

| Gap                              | Severity                                                        |
| -------------------------------- | --------------------------------------------------------------- |
| No "trailing" timestep scheduler | Low — functional output, just not maximally sharp vs. Diffusers |
| 1-step model unsupported         | N/A — we use 4-step                                             |
| LoRA on Q4 base loses quality    | N/A — we use checkpoint path                                    |

### Note on `pipeline.py`

Our existing Python service already sets `timestep_spacing="trailing"` at load time (pipeline.py:91)
and fuses the LoRA via `fuse_lora()` + `unload_lora_weights()`. The "trailing scheduler" gap in
sd.cpp is therefore a regression vs. current quality, worth noting but not a blocker.

---

## 2. pixeldetector.py — Rust Port Assessment

### Short answer: Green light. ~150 lines, 2 crate deps, 2–3 days.

### Algorithm map

| Python                                            | Rust                                    | Lines    |
| ------------------------------------------------- | --------------------------------------- | -------- |
| `PIL BOX resize`                                  | `fast_image_resize` @ `FilterType::Box` | ~5       |
| `PIL NEAREST upscale`                             | `fast_image_resize` (same crate)        | ~3       |
| Gradient sums (numpy diff along axes)             | Plain `Vec` iterators                   | ~15      |
| `scipy.signal.find_peaks(distance=1, height=0.0)` | Hand-roll (see below)                   | ~12      |
| `np.diff + np.median`                             | `std` sort + index                      | ~8       |
| `PIL.quantize(colors=k, dither=0)`                | `kmeans_colors`                         | ~30      |
| k-means distance matrix                           | Plain `Vec` iterators                   | ~15      |
| Orchestration + image I/O                         | —                                       | ~60      |
| **Total**                                         |                                         | **~150** |

### Crate decisions

**`fast_image_resize` v6** (MIT, 13M downloads, updated Jan 2026)

- Explicit `FilterType::Box` — exact area-average semantics matching PIL BOX
- AVX2/Neon SIMD, ~5x faster than scalar
- Handles both the downscale and the NEAREST upscale

**`kmeans_colors` v0.7** (MIT, 522K downloads, updated Sep 2025)

- Pure Rust Hamerly-accelerated k-means
- Returns `.centroids` (palette) + per-pixel `.indices` — maps directly to our distortion calc
- Output differs from PIL's MEDIANCUT/MAXCOVERAGE but visually equivalent at pixel art scales

**Why not `imagequant`?**
`imagequant` v4 is the libimagequant C library rewritten in Rust by the same author — byte-identical
to PIL's `method=Image.Quantize.LIBIMAGEQUANT`. However it is **GPL2 / commercial licensed**. For a
distributed Tauri sidecar that means either open-sourcing the binary or purchasing a pngquant
commercial license. `kmeans_colors` (MIT) avoids this entirely.

### find_peaks hand-roll

With `distance=1, height=0.0`, there's no minimum gap enforcement — every local maximum above
zero qualifies. The full implementation:

```rust
fn find_peaks(signal: &[f64]) -> Vec<usize> {
    let n = signal.len();
    (1..n - 1)
        .filter(|&i| signal[i] > signal[i - 1] && signal[i] >= signal[i + 1] && signal[i] > 0.0)
        .collect()
}
```

The one unmaintained `find_peaks` crate (16 stars, last commit Sep 2020) is not worth pulling in.

### determine_best_k complexity

This is the hairiest function — runs `kmeans_colors` up to 24 times with early stopping when the
rate of distortion improvement drops below 3%. Each call is full k-means convergence on a
downsampled (30%) version of the image. At pixel art sizes (typically 32×32–256×256 after
detection) this is fast; on the full 1024×1024 input it would be slow, but the 30% downsample
keeps it manageable. Still worth benchmarking once implemented.

### Note on `cleanup_pixel_art` quantize method

The Python `determine_best_k` uses `method=0` (MEDIANCUT + kmeans refinement) while
`cleanup_pixel_art` uses `method=1` (MAXCOVERAGE). Both return palette + pixel indices.
`kmeans_colors` replicates neither exactly, but for pixel art cleanup the difference is imperceptible
at the output sizes we produce.

### Remaining open questions

1. **Sidecar I/O interface** — how the Rust binary receives raw image bytes from sd.cpp output and
   returns PNG. Options: stdin/stdout framed bytes, temp file path as CLI arg, or a tiny local
   HTTP server. Temp file path is simplest for a Tauri sidecar (`invoke` → shell out → read file).
2. **Benchmark `determine_best_k`** — 24× k-means on downsampled input should be fast but
   needs a real timing pass before committing to the approach.
3. **Platform testing** — `fast_image_resize` SIMD paths on macOS ARM (Apple Silicon) vs. x86
   Windows. This should be fine (crate has Neon support) but is worth a smoke test.

---

## Next Steps (when picking back up)

1. Create `services/pixeldetector-rs/` as a Cargo binary crate
2. Add `fast_image_resize` + `kmeans_colors` + `image` (for PNG decode/encode) deps
3. Port in order: `k_centroid` → `pixel_detect` → `determine_best_k` → `cleanup_pixel_art`
4. Bench against Python output on a set of reference images
5. Wire into Tauri as a sidecar (temp file I/O path recommended)
6. Decide on sd.cpp integration: Phase 3 Tauri build pipeline
