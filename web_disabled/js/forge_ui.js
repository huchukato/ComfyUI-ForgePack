// ═══════════════════════════════════════════════════════════════════════════════
// Forge UI — shared look for huchukato node packs (ForgeHub brand).
// Copy this file + css/forge_theme.css verbatim into every pack's web/ and import
// from the pack's own js. No cross-pack imports: each install is self-contained.
// ═══════════════════════════════════════════════════════════════════════════════

import { app } from "/scripts/app.js";

const STYLE_ID = "forge-theme-css";

// ── Renderer / load-state helpers (shared through `app`, so the three copies
//    of this file that a page may load agree on one flag) ────────────────────
export function fxIsVueNodes() {
    return !!window.LiteGraph?.vueNodesMode;
}

export function fxIsGraphLoading() {
    return !!app.__fxLoading;
}

// Gate node.size writes during a workflow load: a write here re-flags a clean
// workflow "modified" and fights the renderer's own layout pass. The flag stays
// up for a short window AFTER loadGraphData resolves, because the Vue renderer
// lays widgets out asynchronously once the graph is in.
try {
    if (typeof app.loadGraphData === "function" && !app.__fxLoadGate) {
        app.__fxLoadGate = true;
        const origLoad = app.loadGraphData;
        app.loadGraphData = function (...a) {
            app.__fxLoading = true;
            const r = origLoad.apply(this, a);
            Promise.resolve(r).catch(() => {}).finally(() => {
                setTimeout(() => {
                    app.__fxLoading = false;
                    const pending = app.__fxPendingApply;
                    if (pending) for (const f of [...pending]) { pending.delete(f); try { f(); } catch {} }
                }, 320);
            });
            return r;
        };
    }
} catch {}

/** Defer `f` until the load window has closed (no-op if it already has). */
function fxAfterLoad(f) {
    if (!fxIsGraphLoading()) { f(); return; }
    (app.__fxPendingApply ??= new Set()).add(f);
}

/** Inject forge_theme.css once. Call before building any .fx-* elements. */
export function injectForgeTheme() {
    if (document.getElementById(STYLE_ID)) return;
    const link = document.createElement("link");
    link.id = STYLE_ID;
    link.rel = "stylesheet";
    link.href = new URL("../css/forge_theme.css", import.meta.url).href;
    document.head.appendChild(link);
}

/**
 * Create a DOM widget whose layout height tracks its CONTENT, in both
 * renderers. The element the renderer hosts can be stretched to the allocated
 * height, so all measuring happens on an inner max-content wrapper — reading
 * the hosted element itself feeds back into layout (the inflation loop).
 * getMinHeight/computeLayoutSize are the framework's own mechanisms, so
 * Classic and Nodes 2.0 allocate the right space without hacks; the
 * ResizeObserver re-runs node sizing whenever the content grows/shrinks.
 */
let loadGraceUntil = 0;

export function fxDOMPanel(node, name, el) {
    const inner = document.createElement("div");
    inner.className = "fx-measure";
    while (el.firstChild) inner.appendChild(el.firstChild);
    el.appendChild(inner);
    const contentH = () => Math.ceil(inner.offsetHeight) + 8;
    const widget = node.addDOMWidget(name, "fxPanel", el, {
        serialize: false,
        hideOnZoom: false,
        getMinHeight: contentH,
    });
    try { widget.serializeValue = () => undefined; } catch {}
    // Nodes 2.0 reads this instead of measuring the (stretchable) element.
    try { widget.computeLayoutSize = () => ({ minHeight: contentH(), minWidth: 1 }); } catch {}
    const apply = () => {
        // Runtime-only field, safe to write during a load; node.size is not.
        widget.computedHeight = contentH();
        if (fxIsGraphLoading()) { loadGraceUntil = Date.now() + 4000; fxAfterLoad(apply); return; }
        const size = node.computeSize();
        const cur = node.size?.[1] ?? 0;
        if (size[1] - cur > 2 || (Date.now() > loadGraceUntil && Math.abs(cur - size[1]) > 2)) {
            node.setSize([Math.max(node.size?.[0] ?? 0, size[0]), size[1]]);
        }
        node.setDirtyCanvas?.(true, true);
    };
    new ResizeObserver(apply).observe(inner);
    requestAnimationFrame(apply);
    apply();
    return widget;
}

export function fxEl(tag, cls, text) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    return el;
}

/** Collapsible section: header + body. `setOpen` resizes the node it lives in. */
export function fxSection(node, title, { open = false } = {}) {
    const section = fxEl("div", "fx-section");
    const head = fxEl("button", "fx-section-head");
    const caret = fxEl("span", "fx-caret", "▶");
    head.append(caret, fxEl("span", "", title));
    const count = fxEl("span", "fx-count");
    head.append(count);
    const body = fxEl("div", "fx-section-body");
    section.append(head, body);

    const setOpen = (v) => {
        body.hidden = !v;
        caret.classList.toggle("open", v);
        requestAnimationFrame(() => {
            if (!node) return;
            const snap = () => {
                const size = node.computeSize();
                node.setSize?.([Math.max(node.size?.[0] ?? 0, size[0]), size[1]]);
            };
            if (fxIsGraphLoading()) { fxAfterLoad(snap); return; }
            snap();
        });
    };
    head.onclick = () => setOpen(body.hidden);
    setOpen(open);
    return { el: section, body, head, count, setOpen };
}

// ── Zoom-aware popup menu (never a native <select>) ──────────────────────────
// Lives on document.body so it follows the canvas zoom: the font scales with
// app.canvas.ds.scale so the list reads at the same size as the node text.

let _menu = null;
let _anchor = null;

export function fxCloseMenu() {
    try { _menu?.remove(); } catch {}
    _menu = null;
    _anchor = null;
    document.removeEventListener("pointerdown", _menuOutside, true);
    document.removeEventListener("wheel", _menuWheel, true);
    document.removeEventListener("keydown", _menuEsc, true);
}

function _menuOutside(e) {
    if (!_menu || _menu.contains(e.target)) return;
    if (_anchor && _anchor.contains(e.target)) return;   // the opener toggles itself
    fxCloseMenu();
}
function _menuWheel(e) {
    if (_menu && !_menu.contains(e.target)) fxCloseMenu();
}
function _menuEsc(e) {
    if (e.key === "Escape" && _menu) {
        e.stopPropagation();
        fxCloseMenu();
    }
}

/**
 * items: string | { key, label?, hint?, group?, swatch?, title? }.
 * A second call with the same anchor closes the open menu. The accent is
 * inherited from the closest .fx-panel ancestor of `anchor`.
 */
export function fxMenu(anchor, items, current, onPick) {
    if (_menu && _anchor === anchor) { fxCloseMenu(); return; }
    fxCloseMenu();
    const pop = fxEl("div", "fx-menu");
    pop.setAttribute("role", "listbox");
    const accRoot = anchor?.closest?.(".fx-panel");
    if (accRoot) {
        const cs = getComputedStyle(accRoot);
        for (const v of [
            "--fx-accent", "--fx-accent-hover", "--fx-accent-soft",
            "--fx-bg", "--fx-bg-elev", "--fx-panel", "--fx-panel-hover",
            "--fx-border", "--fx-border-strong",
            "--fx-text", "--fx-muted", "--fx-faint", "--fx-font",
        ]) {
            const val = cs.getPropertyValue(v).trim();
            if (val) pop.style.setProperty(v, val);
        }
    }
    const zoom = Math.max(1, app.canvas?.ds?.scale || 1);
    pop.style.fontSize = (12 * Math.min(zoom, 2.5)).toFixed(2) + "px";
    let lastGroup;
    for (const it of items) {
        const obj = typeof it === "object" ? it : null;
        const key = obj ? obj.key : it;
        if (obj?.group && obj.group !== lastGroup) {
            lastGroup = obj.group;
            pop.append(fxEl("div", "fx-menu-group", obj.group));
        } else if (!obj) lastGroup = undefined;
        const row = fxEl("button", "fx-menu-it" + (key === current ? " on" : ""));
        row.type = "button";
        row.setAttribute("role", "option");
        row.setAttribute("aria-selected", String(key === current));
        if (obj?.title) row.title = obj.title;
        if (obj?.swatch) {
            const s = fxEl("span", "fx-swatch");
            s.style.background = obj.swatch;
            row.append(s);
        }
        row.append(fxEl("span", "", obj ? (obj.label ?? String(key)) : String(it)));
        if (obj?.hint) row.append(fxEl("small", "", obj.hint));
        row.onclick = (e) => { e.stopPropagation(); fxCloseMenu(); onPick(key); };
        pop.append(row);
    }
    document.body.append(pop);
    _menu = pop;
    _anchor = anchor;
    const r = anchor.getBoundingClientRect();
    pop.style.visibility = "hidden";
    requestAnimationFrame(() => {
        const ph = pop.offsetHeight, pw = pop.offsetWidth;
        let x = r.left, y = r.bottom + 4;
        if (y + ph > window.innerHeight - 8) y = Math.max(8, r.top - ph - 4);
        x = Math.min(Math.max(8, x), window.innerWidth - pw - 8);
        pop.style.left = x + "px";
        pop.style.top = y + "px";
        pop.style.visibility = "";
    });
    document.addEventListener("pointerdown", _menuOutside, true);
    document.addEventListener("wheel", _menuWheel, true);
    document.addEventListener("keydown", _menuEsc, true);
}

// ── Per-node accent colour ────────────────────────────────────────────────────
// Chain: node.properties.fxAccent → the pack default in forge_theme.css. The
// property is written ONLY on a user pick (a clean workflow must never open
// "modified"), and picking Default DELETES the key instead of freezing a value.

export const FX_ACCENTS = ["#7c5cff", "#e0509e", "#ff5c6c", "#f5b942", "#34d399", "#38bdf8", "#f66744", "#a3a3b8"];

function _hexRgb(h) {
    const n = parseInt(h.replace("#", ""), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function _mixWhite(h, t) {
    const [r, g, b] = _hexRgb(h);
    const m = (c) => Math.round(c + (255 - c) * t);
    return `rgb(${m(r)}, ${m(g)}, ${m(b)})`;
}

/** Paint `color` onto a .fx-panel root (or several) — sets the three --fx-accent* vars. */
export function fxApplyAccent(root, color) {
    if (!root || !color) return;
    const [r, g, b] = _hexRgb(color);
    for (const el of Array.isArray(root) ? root : [root]) {
        el.style.setProperty("--fx-accent", color);
        el.style.setProperty("--fx-accent-hover", _mixWhite(color, 0.22));
        el.style.setProperty("--fx-accent-soft", `rgba(${r}, ${g}, ${b}, 0.14)`);
    }
}

/** Apply the node's saved accent (if any) to its root(s). Call once at build. */
export function fxAccent(node, root, fallback) {
    const c = node?.properties?.fxAccent || fallback;
    if (c) fxApplyAccent(root, c);
}

const _GEAR_SVG = '<svg viewBox="0 0 24 24"><path d="M19.14 12.94a7.07 7.07 0 0 0 .05-.94 7.07 7.07 0 0 0-.05-.94l2.03-1.58a.5.5 0 0 0 .12-.64l-1.92-3.32a.5.5 0 0 0-.61-.22l-2.39.96a7.03 7.03 0 0 0-1.62-.94l-.36-2.54a.5.5 0 0 0-.5-.42h-3.84a.5.5 0 0 0-.5.42l-.36 2.54c-.59.24-1.13.56-1.62.94l-2.39-.96a.5.5 0 0 0-.61.22L2.7 8.84a.5.5 0 0 0 .12.64l2.03 1.58a7.07 7.07 0 0 0 0 1.88l-2.03 1.58a.5.5 0 0 0-.12.64l1.92 3.32c.13.23.4.32.61.22l2.39-.96c.49.38 1.03.7 1.62.94l.36 2.54c.04.24.25.42.5.42h3.84c.25 0 .46-.18.5-.42l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.23.09.49 0 .61-.22l1.92-3.32a.5.5 0 0 0-.12-.64l-2.03-1.58ZM12 15.5A3.5 3.5 0 1 1 12 8.5a3.5 3.5 0 0 1 0 7Z"/></svg>';

/** Small gear button that opens the accent swatches and persists the pick. */
export function fxAccentButton(node, root, fallback) {
    const b = fxEl("button", "fx-gear");
    b.type = "button";
    b.title = "Accent colour";
    b.innerHTML = _GEAR_SVG;
    fxAccent(node, root, fallback);
    b.onclick = (e) => {
        e.stopPropagation();
        const cur = node?.properties?.fxAccent || "";
        const items = FX_ACCENTS.map((c) => ({ key: c, label: "", swatch: c, title: c }));
        items.push({ key: "", label: "Default", title: "Pack default" });
        fxMenu(b, items, cur, (c) => {
            if (c) node.properties.fxAccent = c;
            else delete node.properties.fxAccent;
            fxAccent(node, root, fallback);
        });
    };
    return b;
}

/** Collapse a widget out of the node body (value still serializes). */
export function fxHideWidget(widget) {
    widget.hidden = true;
    widget.computeSize = () => [0, -4];
    const orig = widget.callback;
    widget.callback = function (...a) { return orig?.apply(this, a); };
    return widget;
}

const label = (w) => w.label || w.name?.replace(/_/g, " ");

/** Segmented pill bar mirroring a combo widget — edits write back to widget.value. */
export function fxSegBar(widget) {
    const seg = fxEl("div", "fx-seg");
    const sync = () => {
        for (const b of seg.children) b.classList.toggle("on", b.dataset.v === String(widget.value));
    };
    for (const v of widget.options?.values ?? []) {
        const b = fxEl("button", "", String(v));
        b.type = "button";
        b.dataset.v = String(v);
        b.onclick = () => { widget.value = v; widget.callback?.(v); sync(); };
        seg.append(b);
    }
    sync();
    return { el: seg, sync };
}

/**
 * LiteGraph's removeInput does not shift `link.target_slot` for the inputs
 * that come after the removed index — every downstream wire then renders on
 * the wrong socket (the "link moved to mask" bug). Rebuild target_slot from
 * each input's own `link` after any removal/reorder.
 */
export function fxReindexLinks(node) {
    for (const [idx, inp] of (node.inputs ?? []).entries()) {
        if (inp.link != null) {
            const l = node.graph?.links?.[inp.link];
            if (l) l.target_slot = idx;
        }
    }
}

/**
 * Give a hidden widget a real input socket — the new-widget/co-exist model:
 * an input whose `widget` option names the widget takes its value from the
 * link when connected; the widget underneath stays alive either way.
 * `node.inputs` order controls socket order — call early in onNodeCreated.
 */
export function fxLinkWidget(node, widget, type) {
    node.inputs ??= [];
    let inp = node.inputs.find((i) => i.widget?.name === widget.name);
    if (!inp) inp = node.addInput(widget.name, type, { widget: { name: widget.name } });
    return inp;
}

/** Styled mirror of a hidden widget — edits write back to widget.value.
 *  Pass `node` to dim + disable the control when the widget's socket is linked. */
export function fxMirrorWidget(widget, node) {
    const row = fxEl("div", "fx-row");
    row.append(fxEl("span", "fx-label", label(widget)));
    const type = widget.type;
    let input, sync;

    if (type === "combo" || Array.isArray(widget.options?.values)) {
        input = fxEl("button", "fx-field fx-combo");
        input.type = "button";
        const vals = widget.options.values ?? [];
        const paint = () => { input.textContent = String(widget.value ?? ""); };
        input.onclick = (e) => {
            e.stopPropagation();
            fxMenu(input, vals, widget.value, (v) => {
                widget.value = v;
                widget.callback?.(v);
                paint();
            });
        };
        sync = paint;
    } else if (type === "customtext" || widget.inputEl?.tagName === "TEXTAREA") {
        input = fxEl("textarea", "fx-field fx-area");
        input.rows = 2;
        sync = () => { input.value = widget.value ?? ""; };
        input.onchange = () => { widget.value = input.value; widget.callback?.(input.value); };
    } else if (type === "toggle" || typeof widget.value === "boolean") {
        input = fxEl("button", "fx-toggle");
        input.type = "button";
        sync = () => input.classList.toggle("on", !!widget.value);
        input.onclick = () => { widget.value = !widget.value; sync(); widget.callback?.(widget.value); };
    } else {
        const isNum = type === "number" || typeof widget.value === "number";
        const num = fxEl("input", "fx-field");
        num.type = isNum ? "number" : "text";
        const o = widget.options || {};
        if (isNum) {
            if (o.min != null) num.min = o.min;
            if (o.max != null) num.max = o.max;
            num.step = Number.isInteger(widget.value) ? 1 : "any";
        }
        sync = () => { num.value = widget.value ?? ""; };
        num.onchange = () => {
            widget.value = isNum ? Number(num.value) : num.value;
            widget.callback?.(widget.value);
        };
        input = num;
        if (isNum) {
            const step = Number(num.step) > 0 ? Number(num.step) : 1;
            const bump = (dir) => {
                let v = (Number.isFinite(widget.value) ? widget.value : Number(num.value) || 0) + dir * step;
                if (o.min != null) v = Math.max(o.min, v);
                if (o.max != null) v = Math.min(o.max, v);
                widget.value = v;
                widget.callback?.(v);
                sync();
            };
            const up = fxEl("button", "fx-spin-up"); up.type = "button";
            const dn = fxEl("button", "fx-spin-down"); dn.type = "button";
            up.tabIndex = dn.tabIndex = -1;
            up.onclick = (e) => { e.stopPropagation(); bump(1); };
            dn.onclick = (e) => { e.stopPropagation(); bump(-1); };
            const spin = fxEl("span", "fx-spin");
            spin.append(up, dn);
            const wrap = fxEl("span", "fx-num-wrap");
            wrap.append(num, spin);
            input = wrap;
        }
    }
    row.append(input);
    const baseSync = sync;
    sync = () => {
        baseSync();
        const linked = !!node?.inputs?.find((i) => i.widget?.name === widget.name && i.link != null);
        row.classList.toggle("fx-linked", linked);
        const ctl = row.querySelector("input,textarea,select,button");
        if (ctl) ctl.disabled = linked;
    };
    sync();
    return { el: row, sync };
}

/**
 * Move `names` widgets off the node into an .fx-section panel appended to
 * `container`. Returns a refresh() to re-sync mirrors after workflow load.
 */
export function fxGroupWidgets(node, container, sectionTitle, names) {
    const { el, body, count } = fxSection(node, sectionTitle);
    const mirrors = [];
    for (const name of names) {
        const w = node.widgets?.find((w) => w.name === name);
        if (!w) continue;
        fxHideWidget(w);
        const m = fxMirrorWidget(w, node);
        mirrors.push(m);
        body.append(m.el);
    }
    count.textContent = mirrors.length;
    container.append(el);
    return () => mirrors.forEach((m) => m.sync());
}

/**
 * Inline Lucide icon from this pack's web/icons/ dir (copied per-pack).
 * Returns a span that fills asynchronously; SVGs inherit currentColor.
 */
const _fxIconCache = {};
export function fxIcon(name, size) {
    const span = document.createElement("span");
    span.className = "fx-icon";
    if (size) span.style.setProperty("--fx-icon-size", `${size}px`);
    if (!_fxIconCache[name]) {
        _fxIconCache[name] = fetch(new URL(`../icons/${name}.svg`, import.meta.url))
            .then((r) => (r.ok ? r.text() : ""))
            .catch(() => "");
    }
    _fxIconCache[name].then((svg) => {
        if (svg) span.innerHTML = svg;
    });
    return span;
}

/** Icon button; label optional (icon-only when omitted). cls: "primary", "on". */
export function fxIconButton(icon, title, onClick, cls = "", label) {
    const b = fxEl("button", `fx-icon-btn${cls ? " " + cls : ""}`);
    b.type = "button";
    if (title) b.title = title;
    b.append(fxIcon(icon));
    if (label) b.append(fxEl("span", "", label));
    if (onClick) b.onclick = onClick;
    return b;
}

/** Pill chip; onClick receives (chip). Toggle handled by caller via .on. */
export function fxChip(label, onClick) {
    const c = fxEl("button", "fx-chip", label);
    c.type = "button";
    if (onClick) c.onclick = () => onClick(c);
    return c;
}

/**
 * Single-select res list: rows of {label, dims} — matches fxResRow styling.
 * onPick(item) fires on click; call ret.set(label) to mark the active row.
 */
export function fxResList(items, onPick) {
    const list = fxEl("div", "fx-reslist");
    const rows = items.map((it) => {
        const r = fxEl("button", "fx-resrow");
        r.type = "button";
        r.append(fxEl("span", "", it.label), fxEl("span", "fx-resdims", it.dims ?? ""));
        r.onclick = () => onPick(it);
        r.dataset.v = it.label;
        list.append(r);
        return r;
    });
    list.set = (label) => rows.forEach((r) => r.classList.toggle("on", r.dataset.v === label));
    return list;
}
