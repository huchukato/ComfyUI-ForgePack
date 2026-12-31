import torch

import folder_paths
import comfy.samplers
import comfy.utils
import nodes
from comfy_extras import nodes_upscale_model

_PIXEL_METHODS = ["lanczos", "bicubic", "bilinear", "area", "nearest-exact"]
_LATENT_METHODS = {"bilinear": "bilinear", "area": "area", "nearest-exact": "nearest-exact", "bicubic": "bicubic"}

_UPSCALE_CACHE = {}


def _upscale_model(name):
    if name not in _UPSCALE_CACHE:
        res = nodes_upscale_model.UpscaleModelLoader.execute(name)
        _UPSCALE_CACHE[name] = res.result[0] if hasattr(res, "result") else res[0]
    return _UPSCALE_CACHE[name]


class ForgeHiRes:
    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "image": ("IMAGE",),
                "scale": ("FLOAT", {"default": 1.5, "min": 1.0, "max": 4.0, "step": 0.05}),
                "upscale_in": (["model", "pixel", "latent"],),
                "upscale_model": (folder_paths.get_filename_list("upscale_models") or ["(no upscale model found)"],
                                  {"tooltip": "ESRGAN-style model (e.g. 4xUltrasharp); used when upscale_in is 'model'."}),
                "upscale_method": (_PIXEL_METHODS,),
                "denoise": ("FLOAT", {"default": 0.4, "min": 0.0, "max": 1.0, "step": 0.01}),
                "steps": ("INT", {"default": 15, "min": 1, "max": 10000}),
                "cfg": ("FLOAT", {"default": 5.0, "min": 0.0, "max": 100.0, "step": 0.1}),
                "sampler_name": (comfy.samplers.KSampler.SAMPLERS,),
                "scheduler": (comfy.samplers.KSampler.SCHEDULERS,),
                "seed": ("INT", {"default": 0, "min": 0, "max": 0xFFFFFFFFFFFFFFFF}),
            },
            "optional": {
                "pipe": ("FORGE_PIPE",),
                "model": ("MODEL",),
                "vae": ("VAE",),
                "positive": ("CONDITIONING",),
                "negative": ("CONDITIONING",),
            }
        }

    RETURN_TYPES = ("IMAGE",)
    FUNCTION = "hires"
    CATEGORY = "Forge"

    def hires(self, image, scale, upscale_in, upscale_model,
              upscale_method, denoise, steps, cfg, sampler_name, scheduler, seed,
              pipe=None, model=None, vae=None, positive=None, negative=None):
        if pipe:
            model = model or pipe["model"]
            vae = vae or pipe["vae"]
            positive = positive or pipe["positive"]
            negative = negative or pipe["negative"]
        if image.ndim == 5:
            image = image.reshape(-1, image.shape[-3], image.shape[-2], image.shape[-1])
        B, H, W, _ = image.shape
        nw = max(8, round(W * scale / 8) * 8)
        nh = max(8, round(H * scale / 8) * 8)

        if upscale_in == "model":
            um = _upscale_model(upscale_model)
            res = nodes_upscale_model.ImageUpscaleWithModel.execute(um, image)
            up = res.result[0] if hasattr(res, "result") else res[0]
            latent = {"samples": vae.encode(up)}
        elif upscale_in == "latent":
            samples = vae.encode(image)
            method = _LATENT_METHODS.get(upscale_method, "bilinear")
            c = vae.spacial_compression_decode()
            up = comfy.utils.common_upscale(samples, max(1, nw // c), max(1, nh // c), method, "disabled")
            latent = {"samples": up}
        else:
            up = comfy.utils.common_upscale(image.movedim(-1, 1), nw, nh, upscale_method, "disabled").movedim(1, -1)
            latent = {"samples": vae.encode(up)}

        sampled = nodes.common_ksampler(model, seed, steps, cfg, sampler_name,
                                        scheduler, positive, negative, latent, denoise=denoise)[0]
        images = vae.decode(sampled["samples"])
        if images.ndim == 5:
            images = images.reshape(-1, images.shape[-3], images.shape[-2], images.shape[-1])
        return (images,)
