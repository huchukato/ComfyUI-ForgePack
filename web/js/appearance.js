import { app } from "/scripts/app.js";

// ForgePack node branding — neutral dark title/body.

const THEME = { nodeColor: "#1d1d1d", nodeBgColor: "#2a2a2a", width: 340 };
const FORGE_NODES = new Set(["ForgeDetailer", "ForgeHiRes", "ForgeRIFE", "ForgeUpscale", "ForgeSampler"]);

app.registerExtension({
    name: "ForgePack.BrandColors",

    beforeRegisterNodeDef(nodeType, nodeData) {
        if (!FORGE_NODES.has(nodeData?.name)) return;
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
            return ret;
        };
    },
});
