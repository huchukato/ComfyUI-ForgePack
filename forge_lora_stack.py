import json


class ForgeLoRAStack:
    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {},
            "hidden": {"lora_stack_state": ("STRING", {"default": "[]"})},
        }

    RETURN_TYPES = ("LORA_STACK",)
    RETURN_NAMES = ("lora_stack",)
    FUNCTION = "build"
    CATEGORY = "Forge"

    def build(self, lora_stack_state="[]"):
        try:
            rows = json.loads(lora_stack_state)
        except (TypeError, ValueError):
            rows = []
        stack = [
            (r["name"], r.get("strength", 1.0), r.get("strength", 1.0))
            for r in rows
            if r.get("on") and r.get("name")
        ]
        return (stack,)
