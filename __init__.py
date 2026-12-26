from .forge_detailer import ForgeDetailer
from .forge_hires import ForgeHiRes
from .forge_rife import ForgeRIFE
from .forge_sampler import ForgeSampler
from .forge_upscale import ForgeUpscale
from .forge_video_resolution import ForgeVideoResolution

NODE_CLASS_MAPPINGS = {
    "ForgeDetailer": ForgeDetailer,
    "ForgeHiRes": ForgeHiRes,
    "ForgeRIFE": ForgeRIFE,
    "ForgeSampler": ForgeSampler,
    "ForgeUpscale": ForgeUpscale,
    "ForgeVideoResolution": ForgeVideoResolution,
}

NODE_DISPLAY_NAME_MAPPINGS = {
    "ForgeDetailer": "Forge Detailer",
    "ForgeHiRes": "Forge HiRes",
    "ForgeRIFE": "Forge RIFE",
    "ForgeSampler": "Forge Sampler",
    "ForgeUpscale": "Forge Upscale",
    "ForgeVideoResolution": "Forge Video Resolution",
}

WEB_DIRECTORY = "./web"

__all__ = ["NODE_CLASS_MAPPINGS", "NODE_DISPLAY_NAME_MAPPINGS", "WEB_DIRECTORY"]
