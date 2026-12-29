// Shared by both pages: small DOM helpers and the thermograph strip.
export const $ = (s, el = document) => el.querySelector(s);
const NS = "http://www.w3.org/2000/svg";
export function svg(tag, attrs = {}, ...kids) { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); e.append(...kids); return e; }
export function h(tag, props = {}, ...kids) { const e = document.createElement(tag); const { data, ...rest } = props; Object.assign(e, rest); for (const [k, v] of Object.entries(data ?? {})) e.setAttribute(k, v); e.append(...kids); return e; }
export const css = (name) => `var(--${name})`;
export const clock = (t, timeZone) => new Date(t * 1000).toLocaleTimeString("en-GB", { timeZone, hour: "2-digit", minute: "2-digit" });
export const deg = (c, f) => `${(f ? (c * 9) / 5 + 32 : c).toFixed(1).replace(/\.0$/, "")} °${f ? "F" : "C"}`;

export const ICON = { normal: "M3 8.5l3.5 3.5L13 4.5", unusual: "M8 2v8M8 13v1.5" }, WORD = { normal: "Normal", unusual: "Unusual reading", insufficient: "Not enough data" };
export const icon = (s) => svg("svg", { width: 16, height: 16, viewBox: "0 0 16 16", "aria-hidden": "true" }, svg("path", { d: ICON[s] ?? "M3 8h10", fill: "none", stroke: "currentColor", "stroke-width": 2.25 }));
/** A thermograph strip. The pen of the real instrument swings on an arm, so its time lines are arcs; data follows the same arcs. */
export function strip(box, { points, timezone, fahrenheit = false, name, alarm, label }) {
  const draw = () => {
    const W = Math.max(300, box.clientWidth), H = W < 560 ? 260 : 340, L = 46, R = 26, T = 26, B = 34;
    const conv = (c) => (fahrenheit ? (c * 9) / 5 + 32 : c);
    const all = points.flatMap((p) => p.slice(1).filter((x) => x !== null).map(conv));
    const stepY = fahrenheit ? 5 : 2, lo = Math.floor((Math.min(...all) - 1) / stepY) * stepY, hi = Math.ceil((Math.max(...all) + 1) / stepY) * stepY;
    const t0 = points[0][0], t1 = points.at(-1)[0], arm = H * 1.5, mid = (T + H - B) / 2;
    const y = (c) => T + ((hi - conv(c)) / (hi - lo)) * (H - T - B);
    const bend = (py) => arm - Math.sqrt(arm * arm - (py - mid) ** 2);
    const flat = (t) => L + ((t - t0) / (t1 - t0 || 1)) * (W - L - R - bend(T));
    const at = (t, c) => { const py = y(c); return [flat(t) + bend(py), py]; };
    const yRaw = (u) => T + ((hi - u) / (hi - lo)) * (H - T - B);
    const arc = (x) => { const s = []; for (let py = T; py <= H - B; py += (H - T - B) / 16) s.push(`${(x + bend(py)).toFixed(1)},${py.toFixed(1)}`); return "M" + s.join("L"); };
    const path = (k) => { let d = "", pen = false; for (const p of points) { if (p[k] === null) { pen = false; continue; } d += (pen ? "L" : "M") + at(p[0], p[k]).map((n) => n.toFixed(1)).join(); pen = true; } return d; };

    const root = svg("svg", { viewBox: `0 0 ${W} ${H}`, height: H, role: "img", tabindex: 0, "aria-label": label });
    for (let u = lo; u <= hi; u += stepY / 2) root.append(svg("path", { d: `M${L},${yRaw(u)}H${W - R + 4}`, stroke: css((u - lo) % stepY ? "grid" : "grid-major"), "stroke-width": (u - lo) % stepY ? 0.6 : 0.9 }));
    for (let u = lo; u <= hi; u += stepY) root.append(svg("text", { x: L - 8, y: yRaw(u) + 4, "text-anchor": "end" }, `${u}°`));
    const every = [2, 3, 6, 12, 24].find((n) => ((W - L - R) * n * 3600) / (t1 - t0) >= 46) ?? 24;       // leave room for each label
    for (let t = Math.ceil(t0 / 3600) * 3600; t <= t1; t += 3600) {
      const hour = Number(clock(t, timezone).slice(0, 2)), major = hour % every === 0;
      root.append(svg("path", { d: arc(flat(t)), fill: "none", stroke: css(major ? "grid-major" : "grid"), "stroke-width": major ? 0.9 : 0.6 }));
      if (major) root.append(svg("text", { x: flat(t) + bend(H - B), y: H - 12, "text-anchor": "middle" }, clock(t, timezone)));
    }
    let run = [];
    const flush = () => { if (run.length > 1) root.append(svg("path", { d: "M" + [...run.map((p) => at(p[0], p[4])), ...run.reverse().map((p) => at(p[0], p[3]))].map((q) => q.map((n) => n.toFixed(1)).join()).join("L") + "Z", fill: css("band"), opacity: 0.85 })); run = []; };
    for (const p of points) p[3] === null ? flush() : run.push(p); flush();
    root.append(svg("path", { d: path(2), fill: "none", stroke: css("near"), "stroke-width": 2, "stroke-linejoin": "round" }));
    root.append(svg("path", { d: path(1), fill: "none", stroke: css("ink"), "stroke-width": 2.25, "stroke-linejoin": "round" }));
    if (alarm) {
      const [ax, ay] = at(alarm.t, alarm.v), left = ax > W * 0.6;
      root.append(svg("circle", { cx: ax, cy: ay, r: 9, fill: "none", stroke: css("alarm"), "stroke-width": 2.5 }));
      root.append(svg("text", { x: ax + (left ? -16 : 16), y: ay + 5, "text-anchor": left ? "end" : "start", class: "mark" }, `${deg(alarm.v, fahrenheit)} at ${clock(alarm.t, timezone)}`));
    }
    const cross = svg("path", { fill: "none", stroke: css("text"), "stroke-width": 1, visibility: "hidden" });
    const dot = svg("circle", { r: 4.5, fill: css("ink"), stroke: css("paper"), "stroke-width": 2, visibility: "hidden" });
    root.append(cross, dot);
    const tip = h("div", { className: "tip", hidden: true });
    let index = points.length - 1;
    const show = (i) => {
      index = Math.max(0, Math.min(points.length - 1, i));
      const p = points[index], [px, py] = at(p[0], p[1]);
      cross.setAttribute("d", arc(flat(p[0]))); dot.setAttribute("cx", px); dot.setAttribute("cy", py);
      cross.setAttribute("visibility", "visible"); dot.setAttribute("visibility", "visible");
      tip.replaceChildren(h("div", {}, clock(p[0], timezone) + " local time"), h("div", {}, h("b", {}, deg(p[1], fahrenheit)), " " + name));
      if (p[2] !== null) tip.append(h("div", {}, h("b", {}, deg(p[2], fahrenheit)), " neighbours"));
      tip.hidden = false;
      const right = px > W / 2; tip.style.left = right ? "3.5rem" : ""; tip.style.right = right ? "" : "1rem";
    };
    const hide = () => { tip.hidden = true; cross.setAttribute("visibility", "hidden"); dot.setAttribute("visibility", "hidden"); };
    root.addEventListener("pointermove", (e) => { const r = root.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * W, py = ((e.clientY - r.top) / r.height) * H, b = bend(Math.max(T, Math.min(H - B, py))); let best = 0; points.forEach((p, i) => { if (Math.abs(flat(p[0]) + b - x) < Math.abs(flat(points[best][0]) + b - x)) best = i; }); show(best); });
    root.addEventListener("pointerleave", hide); root.addEventListener("blur", hide); root.addEventListener("focus", () => { if (root.matches(":focus-visible")) show(index); });
    root.addEventListener("keydown", (e) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); show(index + d); } });
    const key = (cls, text) => h("li", { className: cls }, h("i"), text);
    box.replaceChildren(root, tip, h("ul", { className: "legend" }, key("s", name), key("n", "Middle value of the neighbours"), key("b", "Range of the neighbours")));
  };
  box._watch?.disconnect();
  let width = 0;
  box._watch = new ResizeObserver(() => { if (box.clientWidth && box.clientWidth !== width) { width = box.clientWidth; draw(); } });
  box._watch.observe(box);
}
