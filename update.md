## 0.1.0

- `ForgeDetailer`: SAM3 open-vocabulary detection (face / eyes merged in a single crop / hands / custom prompt), per-region crop → re-sample → feathered paste-back. SAM3 checkpoint loaded lazily from `models/checkpoints`.
- `ForgeHiRes`: pixel or latent upscale + second-pass sampler.
- `ForgeRIFE`: RIFE/FILM frame interpolation in one node (no separate loader). Uniform `multiplier` or per-pair `multiplier_list` schedule.
- `ForgeUpscale`: the whole RelayVSR chain (load → conditioning → 1-step sample → flash VSR decode) in one node.
- `ForgeVideoResolution`: merged from ComfyUI-PerfectVideoResolution, class id renamed (`ComfyUI-PerfectVideoResolution` → `ForgeVideoResolution`).
