import torch

import folder_paths
import comfy.model_management
import comfy.samplers
import nodes


class ForgeSampler:
    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "ckpt_name": (folder_paths.get_filename_list("checkpoints"),),
                "positive_prompt": ("STRING", {"multiline": True, "default": ""}),
                "negative_prompt": ("STRING", {"multiline": True, "default": ""}),
                "width": ("INT", {"default": 832, "min": 64, "max": 8192, "step": 8}),
                "height": ("INT", {"default": 1216, "min": 64, "max": 8192, "step": 8}),
                "batch_size": ("INT", {"default": 1, "min": 1, "max": 64}),
                "steps": ("INT", {"default": 20, "min": 1, "max": 10000}),
                "cfg": ("FLOAT", {"default": 5.0, "min": 0.0, "max": 100.0, "step": 0.1}),
                "sampler_name": (comfy.samplers.KSampler.SAMPLERS,),
                "scheduler": (comfy.samplers.KSampler.SCHEDULERS,),
                "denoise": ("FLOAT", {"default": 1.0, "min": 0.0, "max": 1.0, "step": 0.01}),
                "seed": ("INT", {"default": 0, "min": 0, "max": 0xFFFFFFFFFFFFFFFF}),
            },
            "optional": {
                "model": ("MODEL",),
                "clip": ("CLIP",),
                "vae": ("VAE",),
                "positive": ("CONDITIONING",),
                "negative": ("CONDITIONING",),
                "latent": ("LATENT",),
            },
        }

    RETURN_TYPES = ("IMAGE", "MODEL", "CLIP", "VAE")
    RETURN_NAMES = ("image", "model", "clip", "vae")
    FUNCTION = "generate"
    CATEGORY = "Forge"

    def generate(self, ckpt_name, positive_prompt, negative_prompt, width, height,
                 batch_size, steps, cfg, sampler_name, scheduler, denoise, seed,
                 model=None, clip=None, vae=None, positive=None, negative=None, latent=None):
        # The built-in checkpoint is only loaded when something actually needs it:
        # fully wired inputs skip the load entirely.
        if model is None or vae is None or (clip is None and (positive is None or negative is None)):
            ckpt_model, ckpt_clip, ckpt_vae = nodes.CheckpointLoaderSimple().load_checkpoint(ckpt_name)
            model = model or ckpt_model
            clip = clip or ckpt_clip
            vae = vae or ckpt_vae
        if positive is None:
            positive = nodes.CLIPTextEncode().encode(clip, positive_prompt)[0]
        if negative is None:
            negative = nodes.CLIPTextEncode().encode(clip, negative_prompt)[0]

        if latent is None:
            device = comfy.model_management.intermediate_device()
            latent = {"samples": torch.zeros([batch_size, 4, height // 8, width // 8], device=device)}

        sampled = nodes.common_ksampler(model, seed, steps, cfg, sampler_name,
                                        scheduler, positive, negative, latent, denoise=denoise)[0]
        return (vae.decode(sampled["samples"]), model, clip, vae)
