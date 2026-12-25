import torch

import comfy.samplers
import comfy.utils
import nodes

_PIXEL_METHODS = ["lanczos", "bicubic", "bilinear", "area", "nearest-exact"]
_LATENT_METHODS = {"bilinear": "bilinear", "area": "area", "nearest-exact": "nearest-exact", "bicubic": "bicubic"}


class ForgeHiRes:
    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "image": ("IMAGE",),
                "model": ("MODEL",),
                "vae": ("VAE",),
                "positive": ("CONDITIONING",),
                "negative": ("CONDITIONING",),
                "scale": ("FLOAT", {"default": 1.5, "min": 1.0, "max": 4.0, "step": 0.05}),
                "upscale_in": (["pixel", "latent"],),
                "upscale_method": (_PIXEL_METHODS,),
                "denoise": ("FLOAT", {"default": 0.4, "min": 0.0, "max": 1.0, "step": 0.01}),
                "steps": ("INT", {"default": 12, "min": 1, "max": 10000}),
                "cfg": ("FLOAT", {"default": 5.0, "min": 0.0, "max": 100.0, "step": 0.1}),
                "sampler_name": (comfy.samplers.KSampler.SAMPLERS,),
                "scheduler": (comfy.samplers.KSampler.SCHEDULERS,),
                "seed": ("INT", {"default": 0, "min": 0, "max": 0xFFFFFFFFFFFFFFFF}),
            }
        }

    RETURN_TYPES = ("IMAGE",)
    FUNCTION = "hires"
    CATEGORY = "Forge"

    def hires(self, image, model, vae, positive, negative, scale, upscale_in, upscale_method,
              denoise, steps, cfg, sampler_name, scheduler, seed):
        B, H, W, _ = image.shape
        nw = max(8, round(W * scale / 8) * 8)
        nh = max(8, round(H * scale / 8) * 8)

        if upscale_in == "latent":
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
        return (vae.decode(sampled["samples"]),)
