import torch

import folder_paths
from comfy_extras import nodes_frame_interpolation

_RIFE_CACHE = {}


def _model_list():
    names = folder_paths.get_filename_list("frame_interpolation")
    return names or ["(no frame interpolation model found)"]


def _load(name):
    if name not in _RIFE_CACHE:
        res = nodes_frame_interpolation.FrameInterpolationModelLoader.execute(name)
        _RIFE_CACHE[name] = res.result[0] if hasattr(res, "result") else res[0]
    return _RIFE_CACHE[name]


def _run(patcher, images, multiplier):
    res = nodes_frame_interpolation.FrameInterpolate.execute(patcher, images, multiplier)
    return res.result[0] if hasattr(res, "result") else res[0]


class ForgeRIFE:
    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "enabled": ("BOOLEAN", {"default": True}),
                "frames": ("IMAGE",),
                "model": (_model_list(),),
                "multiplier": ("INT", {"default": 2, "min": 1, "max": 16}),
            },
            "optional": {
                "multiplier_list": ("STRING", {"multiline": True, "default": "",
                                               "tooltip": "Per-pair multiplier schedule, comma-separated (e.g. '2,2,4,4,2'). "
                                                          "Overrides 'multiplier'. Missing trailing pairs default to 2."}),
            },
        }

    RETURN_TYPES = ("IMAGE",)
    FUNCTION = "vfi"
    CATEGORY = "Forge"

    def vfi(self, enabled, frames, model, multiplier, multiplier_list=""):
        if not enabled or frames.shape[0] < 2:
            return (frames,)
        patcher = _load(model)

        sched = None
        if multiplier_list.strip():
            try:
                sched = [int(x.strip()) for x in multiplier_list.split(",") if x.strip()]
            except ValueError:
                sched = None
        if not sched:
            return (_run(patcher, frames, multiplier),)

        parts = [frames[0:1]]
        for i in range(frames.shape[0] - 1):
            m = max(1, sched[i] if i < len(sched) else 2)
            if m < 2:
                parts.append(frames[i + 1:i + 2])
                continue
            out = _run(patcher, frames[i:i + 2], m)
            parts.append(out[1:] if out.shape[0] > 1 else frames[i + 1:i + 2])
        return (torch.cat(parts, 0),)
