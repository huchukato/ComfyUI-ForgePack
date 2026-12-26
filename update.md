## 0.1.1

- `ForgeLoRAStack`: new pipe-style LoRA stacker — `+ Add LoRA` rows with picker/strength/toggle, state serialized with the workflow, applied between checkpoint load and prompt encoding (trigger words work). No MODEL/CLIP sockets exposed — single `lora_stack` pipe into Forge Sampler.
- `ForgeSampler` rework: ckpt/encodes/decode fully internal — removed model/clip/vae/positive/negative overrides. Now outputs `IMAGE` + `LATENT` (raw, for external VAE Decode) and `pipe` carrying the post-LoRA model/clip/vae/conditioning bundle to HiRes and Detailer. New `clip_skip` widget; `width`/`height`/`batch_size` hide when `latent` is linked.
- `ForgeEnhance`: upscale + interpolation in one node with `mode` — `Passthrough` / `Upscale` / `RIFE` / `Upscale + RIFE` (fps-agnostic). `enabled` passthrough switches on Forge RIFE and Forge Upscale (works headless, unlike frontend bypass).
- `ForgeHiRes`/`ForgeDetailer` accept the `pipe` input (per-socket overrides still win); defaults retuned — HiRes `upscale_in=model`, Detailer `denoise 0.4`, `feather 10`, `guide_size 1024`.
- Appearance: theme colors only re-apply while the node still wears them — manual recolors survive reload. Brand assets for the registry listing.

## 0.1.0

- `ForgeDetailer`: SAM3 open-vocabulary detection (face / eyes merged in a single crop / hands / custom prompt), per-region crop → re-sample → feathered paste-back. SAM3 checkpoint loaded lazily from `models/checkpoints`.
- `ForgeHiRes`: pixel or latent upscale + second-pass sampler.
- `ForgeRIFE`: RIFE/FILM frame interpolation in one node (no separate loader). Uniform `multiplier` or per-pair `multiplier_list` schedule.
- `ForgeUpscale`: the whole RelayVSR chain (load → conditioning → 1-step sample → flash VSR decode) in one node.
