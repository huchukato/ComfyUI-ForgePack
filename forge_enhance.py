from .forge_rife import ForgeRIFE, _model_list as _rife_list
from .forge_upscale import ForgeUpscale, _model_list as _vsr_list, _vae_list

MODES = ["Passthrough", "Upscale", "RIFE", "Upscale + RIFE"]


class ForgeEnhance:
    """Upscale + frame interpolation in one node — mode picks which stages run."""

    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "mode": (MODES, {"default": "Upscale + RIFE"}),
                "images": ("IMAGE",),
                "upscale_model": (_vsr_list(),),
                "upscale_vae": (_vae_list(),),
                "detail": ("FLOAT", {"default": 1.0, "min": 0.0, "max": 1.0, "step": 0.01,
                                     "tooltip": "How much of the decoded detail is kept; 1 is the full model output."}),
                "seed": ("INT", {"default": 0, "min": 0, "max": 0xFFFFFFFFFFFFFFFF}),
                "rife_model": (_rife_list(),),
                "multiplier": ("INT", {"default": 2, "min": 1, "max": 16}),
            },
            "optional": {
                "multiplier_list": ("STRING", {"multiline": True, "default": "",
                                               "tooltip": "Per-pair multiplier schedule, comma-separated (e.g. '2,2,4,4,2'). "
                                                          "Overrides 'multiplier'. Missing trailing pairs default to 2."}),
            },
        }

    RETURN_TYPES = ("IMAGE",)
    FUNCTION = "enhance"
    CATEGORY = "Forge"

    def enhance(self, mode, images, upscale_model, upscale_vae, detail, seed,
                rife_model, multiplier, multiplier_list=""):
        out = images
        if mode in ("Upscale", "Upscale + RIFE"):
            out = ForgeUpscale().upscale(True, out, upscale_model, upscale_vae, detail, seed)[0]
        if mode in ("RIFE", "Upscale + RIFE"):
            out = ForgeRIFE().vfi(True, out, rife_model, multiplier, multiplier_list)[0]
        return (out,)
