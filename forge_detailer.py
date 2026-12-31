import torch
import torch.nn.functional as F

import folder_paths
import comfy.sd
import comfy.samplers
import comfy.utils
import nodes
from comfy_extras import nodes_sam3

_SAM3_CACHE = {}

_TARGET_PROMPTS = {
    "face": "face",
    "eyes": "eyes",
    "hands": "hand",
}


def _sam3_model_list():
    names = folder_paths.get_filename_list("checkpoints")
    sam3 = [n for n in names if "sam3" in n.lower()]
    return sam3 or names or ["(no checkpoint found)"]


def _load_sam3(name):
    if name in _SAM3_CACHE:
        return _SAM3_CACHE[name]
    path = folder_paths.get_full_path("checkpoints", name)
    if path is None:
        raise FileNotFoundError(f"SAM3 checkpoint not found: {name}")
    model, clip, _vae, _clipvision = comfy.sd.load_checkpoint_guess_config(
        path,
        output_vae=False,
        output_clip=True,
        output_clipvision=False,
        embedding_directory=folder_paths.get_folder_paths("embeddings"),
    )
    _SAM3_CACHE[name] = (model, clip)
    return model, clip


def _encode_prompt(clip, text):
    tokens = clip.tokenize(text)
    pooled = clip.encode_from_tokens(tokens, return_pooled=True, return_dict=True)
    cond = pooled.pop("cond")
    return [[cond, pooled]]


def _mask_bbox(mask):
    ys = mask.any(dim=-1).nonzero().flatten()
    xs = mask.any(dim=-2).nonzero().flatten()
    if len(ys) == 0 or len(xs) == 0:
        return None
    return xs.min().item(), ys.min().item(), xs.max().item() + 1, ys.max().item() + 1


def _expand_box(box, w, h, factor):
    x1, y1, x2, y2 = box
    bw, bh = x2 - x1, y2 - y1
    cx, cy = (x1 + x2) / 2, (y1 + y2) / 2
    nw, nh = bw * factor, bh * factor
    nx1 = int(max(0, cx - nw / 2))
    ny1 = int(max(0, cy - nh / 2))
    nx2 = int(min(w, cx + nw / 2))
    ny2 = int(min(h, cy + nh / 2))
    return nx1, ny1, max(nx2, nx1 + 8), max(ny2, ny1 + 8)


def _resize_dims(w, h, guide_size, max_size):
    scale = 1.0
    short = min(w, h)
    if short < guide_size:
        scale = guide_size / short
    if max(w, h) * scale > max_size:
        scale = max_size / max(w, h)
    nw = max(8, int(w * scale / 8) * 8)
    nh = max(8, int(h * scale / 8) * 8)
    return nw, nh


def _resize_pixels(img, w, h):
    return F.interpolate(img.movedim(-1, 1), size=(h, w), mode="bilinear", align_corners=False).movedim(1, -1)


def _gaussian_blur(x, radius):
    if radius <= 0:
        return x
    k = radius * 2 + 1
    sigma = max(radius / 2.0, 0.5)
    coords = torch.arange(k, dtype=torch.float32, device=x.device) - radius
    g = torch.exp(-(coords ** 2) / (2 * sigma * sigma))
    g = (g / g.sum()).view(1, 1, 1, k)
    x = F.conv2d(F.pad(x, (radius, radius, 0, 0), mode="reflect"), g)
    x = F.conv2d(F.pad(x, (0, 0, radius, radius), mode="reflect"), g.transpose(2, 3))
    return x


class ForgeDetailer:
    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "image": ("IMAGE",),
                "sam3_model": (_sam3_model_list(),),
                "target": (["face", "eyes", "hands", "custom"],),
                "custom_prompt": ("STRING", {"default": ""}),
                "threshold": ("FLOAT", {"default": 0.5, "min": 0.0, "max": 1.0, "step": 0.01}),
                "denoise": ("FLOAT", {"default": 0.4, "min": 0.0, "max": 1.0, "step": 0.01}),
                "steps": ("INT", {"default": 15, "min": 1, "max": 10000}),
                "cfg": ("FLOAT", {"default": 5.0, "min": 0.0, "max": 100.0, "step": 0.1}),
                "sampler_name": (comfy.samplers.KSampler.SAMPLERS,),
                "scheduler": (comfy.samplers.KSampler.SCHEDULERS,),
                "crop_factor": ("FLOAT", {"default": 2.0, "min": 1.0, "max": 8.0, "step": 0.1}),
                "guide_size": ("INT", {"default": 1024, "min": 64, "max": 4096, "step": 8}),
                "max_size": ("INT", {"default": 1024, "min": 64, "max": 4096, "step": 8}),
                "feather": ("INT", {"default": 10, "min": 0, "max": 100}),
                "seed": ("INT", {"default": 0, "min": 0, "max": 0xFFFFFFFFFFFFFFFF}),
                "max_detections": ("INT", {"default": 5, "min": 1, "max": 50}),
                "refine_iterations": ("INT", {"default": 2, "min": 0, "max": 10}),
            },
            "optional": {
                "pipe": ("FORGE_PIPE",),
                "model": ("MODEL",),
                "vae": ("VAE",),
                "positive": ("CONDITIONING",),
                "negative": ("CONDITIONING",),
            }
        }

    RETURN_TYPES = ("IMAGE", "MASK")
    RETURN_NAMES = ("image", "mask")
    FUNCTION = "detail"
    CATEGORY = "Forge"

    def detail(self, image, sam3_model, target, custom_prompt,
               threshold, denoise, steps, cfg, sampler_name, scheduler, crop_factor,
               guide_size, max_size, feather, seed, max_detections, refine_iterations,
               pipe=None, model=None, vae=None, positive=None, negative=None):
        if pipe:
            model = model or pipe["model"]
            vae = vae or pipe["vae"]
            positive = positive or pipe["positive"]
            negative = negative or pipe["negative"]
        prompt = custom_prompt if target == "custom" else _TARGET_PROMPTS[target]
        if not prompt.strip():
            raise ValueError("ForgeDetailer: custom_prompt is empty")

        sam3, sam3_clip = _load_sam3(sam3_model)
        cond = _encode_prompt(sam3_clip, prompt)

        if image.ndim == 5:
            image = image.reshape(-1, image.shape[-3], image.shape[-2], image.shape[-1])
        B, H, W, _ = image.shape
        out_image = image.clone()
        out_mask = torch.zeros((B, H, W), dtype=torch.float32, device=image.device)
        region_idx = 0

        for b in range(B):
            frame = image[b:b + 1]
            res = nodes_sam3.SAM3_Detect.execute(
                sam3, frame, conditioning=cond,
                threshold=threshold, refine_iterations=refine_iterations,
                individual_masks=True,
            )
            if hasattr(res, "result"):
                res = res.result
            masks, _boxes = res[0], res[1]
            masks = masks.to(frame.device)
            if masks.shape[0] == 0:
                continue
            masks = masks[:max_detections]

            regions = []
            if target == "eyes":
                union = masks.max(dim=0).values
                box = _mask_bbox(union)
                if box is not None:
                    regions.append((box, union))
            else:
                for i in range(masks.shape[0]):
                    box = _mask_bbox(masks[i])
                    if box is not None:
                        regions.append((box, masks[i]))

            for box, mask in regions:
                x1, y1, x2, y2 = _expand_box(box, W, H, crop_factor)
                crop = frame[:, y1:y2, x1:x2, :]
                crop_mask = mask[y1:y2, x1:x2]
                cw, ch = x2 - x1, y2 - y1
                rw, rh = _resize_dims(cw, ch, guide_size, max_size)
                if rw != cw or rh != ch:
                    crop_rs = _resize_pixels(crop, rw, rh)
                    mask_rs = F.interpolate(crop_mask.unsqueeze(0).unsqueeze(0), size=(rh, rw), mode="bilinear", align_corners=False)[0, 0]
                else:
                    crop_rs, mask_rs = crop, crop_mask

                latent = {"samples": vae.encode(crop_rs)}
                latent["noise_mask"] = mask_rs.reshape((-1, 1, rh, rw))
                if latent["samples"].ndim == 5:
                    latent["noise_mask"] = latent["noise_mask"].unsqueeze(2)
                sampled = nodes.common_ksampler(model, seed + region_idx, steps, cfg, sampler_name,
                                                scheduler, positive, negative, latent, denoise=denoise)[0]
                refined = vae.decode(sampled["samples"])
                if refined.ndim == 5:
                    refined = refined.reshape(-1, refined.shape[-3], refined.shape[-2], refined.shape[-1])
                if refined.shape[1] != ch or refined.shape[2] != cw:
                    refined = _resize_pixels(refined, cw, ch)

                mask_full = torch.zeros((H, W), dtype=torch.float32, device=image.device)
                mask_full[y1:y2, x1:x2] = crop_mask
                mask_full = _gaussian_blur(mask_full.unsqueeze(0).unsqueeze(0), feather).clamp(0, 1)[0, 0]

                refined_full = frame.clone()
                refined_full[:, y1:y2, x1:x2, :] = refined[:, :ch, :cw, :]
                m = mask_full.unsqueeze(0).unsqueeze(-1)
                out_image[b:b + 1] = frame * (1 - m) + refined_full * m
                out_mask[b] = torch.maximum(out_mask[b], mask_full)
                region_idx += 1

        return (out_image, out_mask)
