from .forge_detailer import ForgeDetailer
from .forge_enhance import ForgeEnhance
from .forge_hires import ForgeHiRes
from .forge_lora_stack import ForgeLoRAStack
from .forge_rife import ForgeRIFE
from .forge_sampler import ForgeSampler
from .forge_upscale import ForgeUpscale

NODE_CLASS_MAPPINGS = {
    "ForgeDetailer": ForgeDetailer,
    "ForgeEnhance": ForgeEnhance,
    "ForgeHiRes": ForgeHiRes,
    "ForgeLoRAStack": ForgeLoRAStack,
    "ForgeRIFE": ForgeRIFE,
    "ForgeSampler": ForgeSampler,
    "ForgeUpscale": ForgeUpscale,
}

NODE_DISPLAY_NAME_MAPPINGS = {
    "ForgeDetailer": "Forge Detailer",
    "ForgeEnhance": "Forge Enhance",
    "ForgeHiRes": "Forge HiRes",
    "ForgeLoRAStack": "Forge LoRA Stack",
    "ForgeRIFE": "Forge RIFE",
    "ForgeSampler": "Forge Sampler",
    "ForgeUpscale": "Forge Upscale",
}

WEB_DIRECTORY = "./web"

__all__ = ["NODE_CLASS_MAPPINGS", "NODE_DISPLAY_NAME_MAPPINGS", "WEB_DIRECTORY"]
