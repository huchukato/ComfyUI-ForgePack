<p align="center"><img src="https://raw.githubusercontent.com/huchukato/ComfyUI-ForgePack/main/img/forgepack-site.jpg" alt="ComfyUI Forge Pack" width="100%"></p>

# ComfyUI-ForgePack

[![ComfyUI](https://img.shields.io/badge/ComfyUI-Extension-blue?logo=comfyui&style=for-the-badge)](https://github.com/comfyanonymous/ComfyUI)
[![License](https://img.shields.io/badge/License-MIT-green?style=for-the-badge)](LICENSE)
[![Version](https://img.shields.io/github/v/release/huchukato/ComfyUI-ForgePack?style=for-the-badge)](https://github.com/huchukato/ComfyUI-ForgePack/releases)
[![Stars](https://img.shields.io/github/stars/huchukato/ComfyUI-ForgePack?style=for-the-badge&logo=github)](https://github.com/huchukato/ComfyUI-ForgePack)
[![Issues](https://img.shields.io/github/issues/huchukato/ComfyUI-ForgePack?style=for-the-badge&logo=github)](https://github.com/huchukato/ComfyUI-ForgePack/issues)

SAM3-based detailer, hi-res fix, frame interpolation and video upscale nodes for ComfyUI — each a single self-contained node (models picked from combo widgets, lazy-loaded internally). Replaces the FaceDetailer/Ultralytics pipeline and the TensorRT RIFE/Upscaler packs without Impact Pack, Impact Subpack, or any engine builds.

## Nodes

### Forge Detailer

Detect → crop → re-sample → paste-back, in one node.

- `target`: `face`, `eyes`, `hands`, or `custom` (uses `custom_prompt`, any open-vocabulary phrase SAM3 understands)
- `eyes` merges both eyes into a single crop, so the gaze stays coherent (unlike per-eye detailers)
- `sam3_model`: any SAM3 checkpoint in `models/checkpoints`, loaded lazily and cached
- `crop_factor` controls context around the detected region, `guide_size`/`max_size` control the re-render resolution, `feather` blends the paste-back
- Per-region seeds are derived from `seed + region index`, so results are reproducible
- Outputs the refined image and the combined mask of all processed regions

Requires a SAM3 checkpoint (e.g. `sam3.pt`) in `models/checkpoints`. Detection uses the core `SAM3_Detect` internals — no extra packages.

### Forge HiRes

Upscale + second-pass sampler in one node (replaces `easy hiresFix` / `fullkSampler` chains).

- `upscale_in`: `pixel` or `latent`
- `scale`: 1.0–4.0, dimensions snapped to multiples of 8
- `denoise`: second-pass strength (0.3–0.5 typical)

### Forge RIFE

Frame interpolation in a single node — no separate model loader. Uses the core RIFE/FILM (`FrameInterpolate`) path.

- `enabled`: off = passthrough (input returned untouched, model never loaded — works headless, unlike frontend bypass)
- `model`: any checkpoint in `models/frame_interpolation` (e.g. `rife_v4.26.safetensors`), lazy-loaded and cached
- `multiplier`: uniform interpolation factor (2 = double the frame rate)
- `multiplier_list` (optional): per-pair schedule, comma-separated (`2,2,4,4,2`) — overrides `multiplier`

### Forge Upscale

RelayVSR video upscale collapsed into one node (replaces the UNETLoader → RelayVSRConditioning → KSampler → VSRDecode chain). No TensorRT, no engine builds.

- `enabled`: off = passthrough (same headless semantics as Forge RIFE)
- `model`: a RelayVSR checkpoint in `models/diffusion_models` (e.g. `relayvsr_x2_lightx2v_int8_convrot.safetensors`)
- `vae`: the RelayVSR flash VAE in `models/vae` (e.g. `relayvsr_flash_vae_x2_fp32.safetensors`)
- `detail`: how much decoded detail is kept vs the bicubic base (1 = full model output)
- Internally runs a single euler/simple step at cfg 1, exactly like the core RelayVSR workflow

### Forge Sampler

All-in-one sampler: checkpoint, CLIP text encodes and VAE decode live inside the node.

- `ckpt_name` + `positive_prompt`/`negative_prompt` widgets replace Load Checkpoint + 2× CLIPTextEncode + VAE Decode
- Optional `model`/`vae`/`positive`/`negative`/`latent` sockets override the internals — wire them and `ckpt_name` isn't even loaded
- `latent` input for img2img-style flows; otherwise an empty latent from `width`/`height`/`batch_size`
- Output: `IMAGE` (decoded internally)

### Forge Enhance

Upscale → frame interpolation as one switchable stage. `mode` picks what runs:

- `Passthrough` — both off, input returned untouched
- `Upscale` — RelayVSR only
- `RIFE` — interpolation only
- `Upscale + RIFE` — both, in that order

Fps-agnostic: works for 24→48 (MiniMax H3), 25→50 (LTX), or anything `multiplier` produces.

## Install

ComfyUI Manager → search `Forge Detailer`, or:

```bash
cd ComfyUI/custom_nodes
git clone https://github.com/huchukato/ComfyUI-ForgePack
```

No additional dependencies.
