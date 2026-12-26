import { app } from "/scripts/app.js";

// ForgePack node branding — neutral dark title/body.

const THEME = { nodeColor: "#1d1d1d", nodeBgColor: "#2a2a2a", width: 340 };
const FORGE_NODES = new Set(["ForgeDetailer", "ForgeEnhance", "ForgeHiRes", "ForgeLoRAStack", "ForgeRIFE", "ForgeUpscale", "ForgeSampler"]);

const GATED = {
    ForgeSampler: { gate: "latent", names: ["width", "height", "batch_size"] },
    ForgeHiRes: { gate: "pipe", names: ["model", "vae", "positive", "negative"] },
    ForgeDetailer: { gate: "pipe", names: ["model", "vae", "positive", "negative"] },
};

const syncGated = (node, { gate, names }) => {
    const gateOn = node.inputs?.find((i) => i.name === gate)?.link != null;
    for (const name of names) {
        const inp = node.inputs?.find((i) => i.name === name);
        const hide = gateOn && inp?.link == null;
        const w = node.widgets?.find((w) => w.name === name);
        if (w) w.hidden = hide;
        if (inp) inp.hidden = hide;
    }
    node.setSize([node.size[0], node.computeSize()[1]]);
};

app.registerExtension({
    name: "ForgePack.BrandColors",

    beforeRegisterNodeDef(nodeType, nodeData) {
        if (!FORGE_NODES.has(nodeData?.name)) return;
        const spec = GATED[nodeData.name];
        if (spec) {
            const origConn = nodeType.prototype.onConnectionsChange;
            nodeType.prototype.onConnectionsChange = function () {
                const ret = origConn?.apply(this, arguments);
                syncGated(this, spec);
                return ret;
            };
        }
        const orig = nodeType.prototype.onNodeCreated;
        nodeType.prototype.onNodeCreated = function () {
            const ret = orig?.apply(this, arguments);
            if (!this.color) this.color = THEME.nodeColor;
            if (!this.bgcolor) this.bgcolor = THEME.nodeBgColor;
            this.size = this.size || [THEME.width, 80];
            this.size[0] = Math.max(this.size[0], THEME.width);
            return ret;
        };
        const origConfigure = nodeType.prototype.onConfigure;
        nodeType.prototype.onConfigure = function () {
            const ret = origConfigure?.apply(this, arguments);
            const forced = (this.properties?.fxThemeColors || "").split("|");
            if (!this.color || this.color === forced[0] || this.color === THEME.nodeColor)
                this.color = THEME.nodeColor;
            if (!this.bgcolor || this.bgcolor === forced[1] || this.bgcolor === THEME.nodeBgColor)
                this.bgcolor = THEME.nodeBgColor;
            this.properties = this.properties || {};
            this.properties.fxThemeColors = `${THEME.nodeColor}|${THEME.nodeBgColor}`;
            if (spec) syncGated(this, spec);
            return ret;
        };
    },
});
