import folder_paths
import nodes
import comfy.sd
from comfy_extras import nodes_wan

_MODEL_CACHE = {}
_VAE_CACHE = {}


def _model_list():
    names = folder_paths.get_filename_list("diffusion_models")
    vsr = [n for n in names if "relayvsr" in n.lower() or "vsr" in n.lower()]
    return vsr or names or ["(no diffusion model found)"]


def _vae_list():
    names = folder_paths.get_filename_list("vae")
    vsr = [n for n in names if "relayvsr" in n.lower() or "vsr" in n.lower()]
    return vsr or names or ["(no VAE found)"]


def _load_model(name):
    if name not in _MODEL_CACHE:
        path = folder_paths.get_full_path("diffusion_models", name)
        if path is None:
            raise FileNotFoundError(f"Upscale model not found: {name}")
        _MODEL_CACHE[name] = comfy.sd.load_diffusion_model(path)
    return _MODEL_CACHE[name]


def _load_vae(name):
    if name not in _VAE_CACHE:
        _VAE_CACHE[name] = nodes.VAELoader().load_vae(name)[0]
    return _VAE_CACHE[name]


class ForgeUpscale:
    """RelayVSR video upscale as a single node: conditioning -> 1-step sample -> flash decode."""

    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "enabled": ("BOOLEAN", {"default": True}),
                "images": ("IMAGE",),
                "model": (_model_list(),),
                "vae": (_vae_list(),),
                "detail": ("FLOAT", {"default": 1.0, "min": 0.0, "max": 1.0, "step": 0.01,
                                     "tooltip": "How much of the decoded detail is kept; 1 is the full model output."}),
                "seed": ("INT", {"default": 0, "min": 0, "max": 0xFFFFFFFFFFFFFFFF}),
            },
        }

    RETURN_TYPES = ("IMAGE",)
    FUNCTION = "upscale"
    CATEGORY = "Forge"

    def upscale(self, enabled, images, model, vae, detail, seed):
        if not enabled:
            return (images,)
        model_patcher = _load_model(model)
        res = nodes_wan.RelayVSRConditioning.execute(model_patcher, images)
        positive, latent = res.result if hasattr(res, "result") else res
        sampled = nodes.common_ksampler(model_patcher, seed, 1, 1.0, "euler", "simple",
                                        positive, positive, latent, denoise=1.0)[0]
        dec = nodes_wan.VSRDecode.execute(_load_vae(vae), sampled, images, detail)
        return (dec.result[0] if hasattr(dec, "result") else dec[0],)
