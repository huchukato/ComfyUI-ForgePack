import { app } from "/scripts/app.js";
import { injectForgeTheme, fxEl, fxDOMPanel, fxSegBar, fxHideWidget, fxMirrorWidget, fxGroupWidgets, fxApplyAccent, fxAccentButton, fxLinkWidget, fxReindexLinks } from "./forge_ui.js";

// Forge face for the single-node wrappers: the stock widget stack is replaced
// by one styled panel — head controls for the daily knobs, a collapsible
// Settings section for the rest, seed + control_after_generate row at the
// bottom. Widgets stay alive underneath (hidden) so workflows serialize
// unchanged.

const ACCENT = "#7c5cff";

// head: widgets mirrored on top (seg = segmented bar, mirror = field/combo)
// settings: widget names collapsed into the Settings section
// seed: show the seed + control_after_generate row
const FACES = {
    ForgeDetailer: {
        head: [
            { name: "sam3_model" },
            { name: "target", kind: "seg" },
            { name: "denoise" },
        ],
        seed: true,
        settings: ["custom_prompt", "threshold", "steps", "cfg", "sampler_name", "scheduler",
            "crop_factor", "guide_size", "max_size", "feather", "max_detections", "refine_iterations"],
    },
    ForgeHiRes: {
        head: [
            { name: "upscale_in", kind: "seg" },
            { name: "scale" },
            { name: "denoise" },
        ],
        seed: true,
        settings: ["upscale_model", "upscale_method", "steps", "cfg", "sampler_name", "scheduler"],
    },
    ForgeSampler: {
        head: [
            { name: "ckpt_name" },
            { name: "positive_prompt" },
            { name: "negative_prompt" },
            { name: "sampler_name" },
            { name: "scheduler" },
            { name: "steps" },
            { name: "cfg" },
            { name: "denoise" },
        ],
        seed: true,
        settings: ["width", "height", "batch_size"],
        link: { positive_prompt: "STRING", negative_prompt: "STRING", seed: "INT" },
    },
    ForgeRIFE: {
        head: [
            { name: "model" },
            { name: "multiplier" },
        ],
        settings: ["multiplier_list"],
    },
    ForgeUpscale: {
        head: [
            { name: "model" },
            { name: "vae" },
            { name: "detail" },
        ],
        seed: true,
    },
};

const findWidget = (node, name) => node.widgets?.find((w) => w.name === name);

function buildFace(node, spec) {
    const syncs = [];
    const root = fxEl("div", "fx-panel fx-face");

    // Widget sockets declared by the spec — same mechanism the frontend uses
    // when a link is dropped on a widget (input.widget co-existence).
    for (const [wname, wtype] of Object.entries(spec.link ?? {})) {
        const w = findWidget(node, wname);
        if (w) fxLinkWidget(node, w, wtype);
    }

    for (const item of spec.head ?? []) {
        const w = findWidget(node, item.name);
        if (!w) continue;
        fxHideWidget(w);
        if (item.kind === "seg" && w.options?.values) {
            const s = fxSegBar(w);
            syncs.push(s.sync);
            root.append(fxEl("div", "fx-face-label", w.label || item.name.replace(/_/g, " ")), s.el);
        } else {
            const m = fxMirrorWidget(w, node);
            syncs.push(m.sync);
            root.append(m.el);
        }
    }

    if (spec.settings?.length) {
        syncs.push(fxGroupWidgets(node, root, "Settings", spec.settings));
        root.querySelector(".fx-section-head")?.append(fxAccentButton(node, root, ACCENT));
    }

    if (spec.seed) {
        const seedW = findWidget(node, "seed");
        const ctrlW = findWidget(node, "control_after_generate");
        if (seedW) {
            fxHideWidget(seedW);
            const m = fxMirrorWidget(seedW, node);
            syncs.push(m.sync);
            if (ctrlW?.options?.values) {
                fxHideWidget(ctrlW);
                const c = fxMirrorWidget(ctrlW);
                c.el.querySelector(".fx-label")?.remove();
                c.el.style.flex = "0 0 auto";
                syncs.push(c.sync);
                m.el.append(c.el);
            }
            root.append(m.el);
        }
    }

    return { root, sync: () => syncs.forEach((s) => s()) };
}

// Nodes with real sockets: only widget-bound inputs are stale (Nodes 2.0
// co-exist model + older saves), real inputs/outputs stay untouched.
function sweepWidgetInputs(node) {
    const keep = node.__fxLinks ?? {};
    let removed = false;
    for (let i = (node.inputs ?? []).length - 1; i >= 0; i--) {
        const inp = node.inputs[i];
        if (inp.widget && !(inp.widget.name in keep)) {
            node.removeInput(i);
            removed = true;
        }
    }
    if (removed) fxReindexLinks(node);
}

app.registerExtension({
    name: "ForgePack.ForgeFaces",

    beforeRegisterNodeDef(nodeType, nodeData) {
        const spec = FACES[nodeData?.name];
        if (!spec) return;
        if (nodeType.prototype._fxFacePatched) return;
        nodeType.prototype._fxFacePatched = true;

        const origConn = nodeType.prototype.onConnectionsChange;
        nodeType.prototype.onConnectionsChange = function () {
            const ret = origConn?.apply(this, arguments);
            if (!app.configuringGraph) sweepWidgetInputs(this);
            this.__fxFace?.sync();
            return ret;
        };

        const origCreated = nodeType.prototype.onNodeCreated;
        nodeType.prototype.onNodeCreated = function () {
            const ret = origCreated?.apply(this, arguments);
            injectForgeTheme();
            this.__fxLinks = spec.link ?? {};
            sweepWidgetInputs(this);
            for (const w of this.widgets ?? []) fxHideWidget(w);
            const face = buildFace(this, spec);
            fxApplyAccent(face.root, this.properties?.fxAccent || ACCENT);
            fxDOMPanel(this, "forge_face", face.root);
            this.__fxFace = face;
            face.sync();
            return ret;
        };

        const origConfigure = nodeType.prototype.onConfigure;
        nodeType.prototype.onConfigure = function () {
            const ret = origConfigure?.apply(this, arguments);
            sweepWidgetInputs(this);
            this.__fxFace?.sync();
            return ret;
        };
    },

    loadedGraphNode(node) {
        if (!FACES[node?.comfyClass]) return;
        if (!app.configuringGraph) return sweepWidgetInputs(node);
        let tries = 0;
        const t = setInterval(() => {
            if (!app.configuringGraph || ++tries > 600) {
                clearInterval(t);
                if (!app.configuringGraph) sweepWidgetInputs(node);
            }
        }, 50);
    },
});
