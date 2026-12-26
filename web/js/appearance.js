import { app } from "/scripts/app.js";

// ForgePack node branding — neutral dark title/body.

const THEME = { nodeColor: "#1d1d1d", nodeBgColor: "#2a2a2a", width: 340 };
const FORGE_NODES = new Set(["ForgeDetailer", "ForgeEnhance", "ForgeHiRes", "ForgeLoRAStack", "ForgeRIFE", "ForgeUpscale", "ForgeSampler"]);

const syncLatentGated = (node) => {
    const latent = node.inputs?.find((i) => i.name === "latent");
    const hide = latent?.link != null;
    for (const name of ["width", "height"]) {
        const w = node.widgets?.find((w) => w.name === name);
        if (w) w.hidden = hide;
        const inp = node.inputs?.find((i) => i.name === name);
        if (inp) inp.hidden = hide;
    }
    node.setSize([node.size[0], node.computeSize()[1]]);
};

app.registerExtension({
    name: "ForgePack.BrandColors",

    beforeRegisterNodeDef(nodeType, nodeData) {
        if (!FORGE_NODES.has(nodeData?.name)) return;
        if (nodeData.name === "ForgeSampler") {
            const origConn = nodeType.prototype.onConnectionsChange;
            nodeType.prototype.onConnectionsChange = function () {
                const ret = origConn?.apply(this, arguments);
                syncLatentGated(this);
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
            this.color = THEME.nodeColor;
            this.bgcolor = THEME.nodeBgColor;
            if (nodeData.name === "ForgeSampler") syncLatentGated(this);
            return ret;
        };
    },
});
