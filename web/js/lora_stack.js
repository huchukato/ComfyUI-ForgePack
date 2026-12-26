import { app } from "/scripts/app.js";
import { api } from "/scripts/api.js";

// Forge LoRA Stack — one DOM widget renders the whole stack; state lives in the
// hidden `lora_stack_state` input so it serializes with the workflow.

const STATE_WIDGET = "lora_stack_state";
const ROW_H = 32;
const HEADER_H = 46;

let loraNames = null;
const loadLoras = async () => {
    if (!loraNames) {
        try {
            const info = await (await api.fetchApi("/object_info/LoraLoader")).json();
            loraNames = info?.LoraLoader?.input?.required?.lora_name?.[0] ?? [];
        } catch {
            loraNames = [];
        }
    }
    return loraNames;
};

const getRows = (node) => {
    const w = node.widgets?.find((w) => w.name === STATE_WIDGET);
    try {
        return JSON.parse(w?.value || "[]");
    } catch {
        return [];
    }
};

const setRows = (node, rows) => {
    const w = node.widgets?.find((w) => w.name === STATE_WIDGET);
    if (w) w.value = JSON.stringify(rows);
    node.setDirtyCanvas?.(true, true);
};

const contentHeight = (rows) => HEADER_H + Math.max(rows.length, 1) * ROW_H + 8;

const CSS = `
.forge-ls { display:flex; flex-direction:column; gap:6px; padding:6px; box-sizing:border-box; font:12px/1.4 sans-serif; }
.forge-ls button, .forge-ls select, .forge-ls input { font:inherit; }
.forge-ls .add { width:100%; padding:7px 10px; border:0; border-radius:6px; background:#e8532f; color:#fff; font-weight:600; cursor:pointer; }
.forge-ls .add:hover { filter:brightness(1.1); }
.forge-ls .row { display:flex; align-items:center; gap:6px; background:#1d1d1d; border:1px solid #333; border-radius:6px; padding:5px 7px; }
.forge-ls .row.off { opacity:.45; }
.forge-ls select { flex:1; min-width:0; background:#141414; color:#ddd; border:1px solid #3a3a3a; border-radius:4px; padding:4px; }
.forge-ls select.missing { color:#e8532f; }
.forge-ls .str { width:56px; background:#141414; color:#ddd; border:1px solid #3a3a3a; border-radius:4px; padding:4px; text-align:right; }
.forge-ls .del { background:none; border:0; color:#888; cursor:pointer; padding:0 2px; font-size:15px; }
.forge-ls .del:hover { color:#e8532f; }
.forge-ls .tog { position:relative; width:30px; height:16px; flex:none; }
.forge-ls .tog input { position:absolute; inset:0; margin:0; opacity:0; cursor:pointer; }
.forge-ls .tog i { position:absolute; inset:0; background:#444; border-radius:10px; transition:.15s; pointer-events:none; }
.forge-ls .tog i::after { content:""; position:absolute; top:2px; left:2px; width:12px; height:12px; border-radius:50%; background:#bbb; transition:.15s; }
.forge-ls .tog input:checked + i { background:#e8532f; }
.forge-ls .tog input:checked + i::after { left:16px; background:#fff; }
.forge-ls .empty { color:#777; text-align:center; padding:8px 4px; }
`;

let cssDone = false;
const injectCss = () => {
    if (cssDone) return;
    cssDone = true;
    const el = document.createElement("style");
    el.textContent = CSS;
    document.head.appendChild(el);
};

const buildRow = (node, row, rows, names, rerender) => {
    const el = document.createElement("div");
    el.className = "forge-ls row" + (row.on ? "" : " off");

    const sel = document.createElement("select");
    const opts = row.name && !names.includes(row.name) ? [row.name, ...names] : names;
    if (!opts.includes(row.name)) sel.classList.add("missing");
    for (const n of opts) {
        const o = document.createElement("option");
        o.value = n;
        o.textContent = n;
        sel.appendChild(o);
    }
    sel.value = row.name || "";
    sel.onchange = () => { row.name = sel.value; setRows(node, rows); };

    const str = document.createElement("input");
    str.className = "str";
    str.type = "number";
    str.step = "0.05";
    str.value = row.strength ?? 1;
    str.onchange = () => { row.strength = parseFloat(str.value) || 0; setRows(node, rows); };

    const tog = document.createElement("label");
    tog.className = "tog";
    const tglIn = document.createElement("input");
    tglIn.type = "checkbox";
    tglIn.checked = !!row.on;
    const togI = document.createElement("i");
    tog.append(tglIn, togI);
    tglIn.onchange = () => { row.on = tglIn.checked; setRows(node, rows); rerender(); };

    const del = document.createElement("button");
    del.className = "del";
    del.textContent = "×";
    del.onclick = () => { rows.splice(rows.indexOf(row), 1); setRows(node, rows); rerender(); };

    el.append(sel, str, tog, del);
    return el;
};

app.registerExtension({
    name: "ForgePack.LoRAStack",

    beforeRegisterNodeDef(nodeType, nodeData) {
        if (nodeData?.name !== "ForgeLoRAStack") return;

        const orig = nodeType.prototype.onNodeCreated;
        nodeType.prototype.onNodeCreated = function () {
            const ret = orig?.apply(this, arguments);
            injectCss();

            const stateWidget = this.widgets?.find((w) => w.name === STATE_WIDGET);
            if (stateWidget) {
                stateWidget.hidden = true;
                stateWidget.computeSize = () => [0, -4];
            }

            const root = document.createElement("div");
            root.className = "forge-ls";

            const node = this;
            const render = async () => {
                const rows = getRows(node);
                const names = await loadLoras();
                root.textContent = "";

                const add = document.createElement("button");
                add.className = "add";
                add.textContent = "+ Add LoRA";
                add.onclick = () => {
                    rows.push({ name: names[0] || "", strength: 1.0, on: true });
                    setRows(node, rows);
                    render();
                };
                root.appendChild(add);

                if (!rows.length) {
                    const empty = document.createElement("div");
                    empty.className = "empty";
                    empty.textContent = "No LoRAs — click Add LoRA to stack one";
                    root.appendChild(empty);
                }
                for (const row of rows) root.appendChild(buildRow(node, row, rows, names, render));
            };
            render();

            const widget = node.addDOMWidget("loras_ui", "forge_lora_stack", root, {
                getMinHeight: () => contentHeight(getRows(node)),
                getMaxHeight: () => contentHeight(getRows(node)),
            });
            widget.computeLayoutSize = () => ({
                minHeight: contentHeight(getRows(node)),
                minWidth: 320,
            });
            return ret;
        };

        const origConfigure = nodeType.prototype.onConfigure;
        nodeType.prototype.onConfigure = function () {
            const ret = origConfigure?.apply(this, arguments);
            const stateWidget = this.widgets?.find((w) => w.name === STATE_WIDGET);
            if (stateWidget) stateWidget.hidden = true;
            return ret;
        };
    },
});
