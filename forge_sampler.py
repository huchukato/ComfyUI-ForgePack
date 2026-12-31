import torch

import folder_paths
import comfy.model_management
import comfy.sample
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
                "clip_skip": ("INT", {"default": -1, "min": -24, "max": -1, "step": 1}),
                "seed": ("INT", {"default": 0, "min": 0, "max": 0xFFFFFFFFFFFFFFFF}),
            },
            "optional": {
                "latent": ("LATENT",),
                "lora_stack": ("LORA_STACK",),
                "model": ("MODEL",),
                "clip": ("CLIP",),
                "vae": ("VAE",),
            },
        }

    RETURN_TYPES = ("IMAGE", "LATENT", "FORGE_PIPE")
    RETURN_NAMES = ("image", "latent", "pipe")
    FUNCTION = "generate"
    CATEGORY = "Forge"

    def generate(self, ckpt_name, positive_prompt, negative_prompt, width, height,
                 batch_size, steps, cfg, sampler_name, scheduler, denoise, clip_skip, seed,
                 latent=None, lora_stack=None, model=None, clip=None, vae=None):
        if model is None or clip is None or vae is None:
            model, clip, vae = nodes.CheckpointLoaderSimple().load_checkpoint(ckpt_name)
        for lora_name, strength_model, strength_clip in lora_stack or []:
            model, clip = nodes.LoraLoader().load_lora(model, clip, lora_name, strength_model, strength_clip)
        if clip_skip != -1:
            clip = nodes.CLIPSetLastLayer().set_last_layer(clip, clip_skip)[0]
        positive = nodes.CLIPTextEncode().encode(clip, positive_prompt)[0]
        negative = nodes.CLIPTextEncode().encode(clip, negative_prompt)[0]

        if latent is None:
            device = comfy.model_management.intermediate_device()
            channels = getattr(getattr(model, "latent_format", None), "latent_channels", 4)
            latent = {"samples": torch.zeros([batch_size, channels, height // 8, width // 8], device=device)}
        else:
            latent = latent.copy()
            latent["samples"] = comfy.sample.fix_empty_latent_channels(model, latent["samples"])

        sampled = nodes.common_ksampler(model, seed, steps, cfg, sampler_name,
                                        scheduler, positive, negative, latent, denoise=denoise)[0]
        pipe = {"model": model, "clip": clip, "vae": vae, "positive": positive, "negative": negative}
        return (vae.decode(sampled["samples"]), sampled, pipe)
