const $ = (s, el = document) => el.querySelector(s);
const NS = "http://www.w3.org/2000/svg";
function svg(tag, attrs = {}, ...kids) { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); e.append(...kids); return e; }
function h(tag, props = {}, ...kids) { const e = document.createElement(tag); const { data, ...rest } = props; Object.assign(e, rest); for (const [k, v] of Object.entries(data ?? {})) e.setAttribute(k, v); e.append(...kids); return e; }
let chain = null;
const css = (name) => `var(--${name})`;
const clock = (t, timeZone) => new Date(t * 1000).toLocaleTimeString("en-GB", { timeZone, hour: "2-digit", minute: "2-digit" });
const deg = (c, f) => `${(f ? (c * 9) / 5 + 32 : c).toFixed(1).replace(/\.0$/, "")} °${f ? "F" : "C"}`;

/** A thermograph strip. The pen of the real instrument swings on an arm, so its time lines are arcs; data follows the same arcs. */
function strip(box, { points, timezone, fahrenheit = false, name, alarm, label }) {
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

function spark(points) {
  const s = svg("svg", { viewBox: "0 0 200 36", preserveAspectRatio: "none", class: "spark", "aria-hidden": "true" });
  if (points.length < 2) return s;
  const vals = points.flatMap((p) => [p[1], p[2]].filter((x) => x !== null)), lo = Math.min(...vals), span = Math.max(4, Math.max(...vals) - lo), t0 = points[0][0], t1 = points.at(-1)[0];
  const d = (k) => { let out = "", pen = false; for (const p of points) { if (p[k] === null) { pen = false; continue; } out += `${pen ? "L" : "M"}${((p[0] - t0) / (t1 - t0)) * 200},${33 - ((p[k] - lo) / span) * 30}`; pen = true; } return out; };
  for (const [k, c] of [[2, "near"], [1, "ink"]]) s.append(svg("path", { d: d(k), fill: "none", stroke: css(c), "stroke-width": 1.75, "vector-effect": "non-scaling-stroke" }));
  return s;
}

const ICON = { normal: "M3 8.5l3.5 3.5L13 4.5", unusual: "M8 2v8M8 13v1.5" }, WORD = { normal: "Normal", unusual: "Unusual reading", insufficient: "Not enough data" };
const icon = (s) => svg("svg", { width: 16, height: 16, viewBox: "0 0 16 16", "aria-hidden": "true" }, svg("path", { d: ICON[s] ?? "M3 8h10", fill: "none", stroke: "currentColor", "stroke-width": 2.25 }));
// The market settles after the day ends, so yesterday's alert stays on show today. Just after midnight there is no new day to show yet either.
const current = (c) => (c.yesterday?.alarm && !c.today?.alarm ? c.yesterday : c.today ?? c.yesterday);

const percent = (p) => (p < 0.01 ? "less than 1%" : `about ${Math.round(p * 100)}%`);
const expected = (m) => (m?.chance === undefined ? "" : ` An hour or more earlier, the market gave ${percent(m.chance)} to a high in that range or above.`);
/** Links to the records on Solana, newest day first. Empty until the first record exists. */
function onChain(c) {
  const days = Object.entries(chain?.records[c.icao] ?? {}).sort((a, b) => (a[0] < b[0] ? 1 : -1)); if (!days.length) return [];
  const links = days.flatMap(([day, address], i) => [i ? ", " : "", h("a", { href: `https://explorer.solana.com/address/${address}?cluster=${chain.network}` }, day)]);
  return [h("p", {}, "Verdicts recorded on Solana’s test network: ", ...links, ".")];
}
function explain(c) {
  const d = current(c), f = c.fahrenheit;
  if (d.alarm) return `At ${clock(d.alarm.t, c.timezone)} ${c.station} read ${deg(d.alarm.v, f)} while its neighbours read about ${deg(d.alarm.med, f)}.${d.alarm.without === null ? "" : ` Without that reading the day’s high would be ${deg(d.alarm.without, f)}.`}${expected(d.alarm.market)}`;
  return `Every reading that could be checked moved with the neighbours. The high ${d.final ? "was" : "so far is"} ${deg(d.high.v, f)}, at ${clock(d.high.t, c.timezone)}.`;
}

const open = new Set();
function station(c) {
  const d = current(c), f = c.fahrenheit, id = `detail-${c.icao}`;
  const li = h("li", { className: d.status });
  const detail = h("div", { className: "detail", id, hidden: true });
  const chev = svg("svg", { class: "chev", width: 12, height: 12, viewBox: "0 0 12 12", "aria-hidden": "true" }, svg("path", { d: "M4 1l5 5-5 5", fill: "none", stroke: "currentColor", "stroke-width": 2 }));
  const btn = h("button", { type: "button", className: "row", data: { "aria-expanded": "false", "aria-controls": id } },
    h("span", {}, h("strong", {}, c.city), h("small", {}, `${c.station} (${c.icao})`)),
    h("span", { className: "status" }, icon(d.status), d.alarm?.market?.unlikely ? "Unusual, and unlikely to the market" : WORD[d.status]),
    h("span", {}, `High ${deg(d.high.v, f)}`, h("span", { className: "sub" }, d.final ? "Yesterday, final" : c.today ? "So far today" : "Day just ended")),
    spark(c.points), chev);
  const toggle = (on) => {
    btn.setAttribute("aria-expanded", on); detail.hidden = !on; on ? open.add(c.icao) : open.delete(c.icao);
    if (!on || detail.childElementCount) return;
    const box = h("div", { className: "strip" }), rows = c.points.slice(-24).reverse();
    const body = h("tbody", {}, ...rows.map((p) => h("tr", {}, h("td", {}, clock(p[0], c.timezone)), h("td", {}, deg(p[1], f)), h("td", {}, p[2] === null ? "None" : deg(p[2], f)))));
    const head = h("thead", {}, h("tr", {}, ...["Local time", c.icao, "Neighbours"].map((x) => h("th", { scope: "col" }, x))));
    detail.append(h("p", {}, explain(c)), box, h("p", {}, "Compared with " + c.neighbours.map((n) => `${n.name} (${n.km} km)`).join(", ") + "."), ...onChain(c),
      h("details", {}, h("summary", {}, "Show the last 24 readings"), h("div", { className: "scroll" }, h("table", {}, head, body))));
    strip(box, { points: c.points, timezone: c.timezone, fahrenheit: f, name: c.station, alarm: d.alarm, label: `${c.station}, recent readings. ${explain(c)} Use the arrow keys to read values.` });
  };
  btn.addEventListener("click", () => toggle(detail.hidden));
  li.append(btn, detail);
  if (open.has(c.icao)) queueMicrotask(() => toggle(true));
  return li;
}

async function live() {
  try {
    const res = await fetch("data/status.json", { cache: "no-store" });
    if (!res.ok) throw new Error(res.status);
    chain = await fetch("data/chain.json", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null), () => null);       // there may be no records yet
    const s = await res.json(), age = Math.round((Date.now() / 1000 - s.updated) / 60);
    $("#updated").textContent = age > 45 ? `Readings are ${age > 119 ? Math.round(age / 60) + " hours" : age + " minutes"} old. Verdicts below may be out of date.` : `Updated ${age < 1 ? "just now" : age === 1 ? "1 minute ago" : age + " minutes ago"}`;
    const checked = s.cities.filter((c) => c.last && current(c) && current(c).status !== "insufficient"), rest = s.cities.filter((c) => !checked.includes(c));
    const odd = checked.filter((c) => current(c).status === "unusual").length;
    checked.sort((a, b) => (current(b).status === "unusual") - (current(a).status === "unusual") || a.city.localeCompare(b.city));
    $("#summary").textContent = `${odd ? `${odd} of ${checked.length} stations ${odd === 1 ? "has" : "have"} an unusual reading.` : `No unusual readings at the ${checked.length} stations we can check.`} A verdict can change until the local day ends.`;
    $("#stations").replaceChildren(...checked.map(station));
    const box = $("#unchecked"); box.hidden = !rest.length;
    $("summary", box).textContent = `${rest.length} more stations settle markets but cannot be checked yet`;
    $("ul", box).replaceChildren(...rest.sort((a, b) => a.city.localeCompare(b.city)).map((c) => h("li", {}, `${c.city} (${c.icao})`)));
  } catch {
    $("#updated").textContent = "Live readings did not load";
    if (!$("#stations").childElementCount) $("#summary").replaceChildren(h("span", { className: "error" }, "Live readings did not load. Reload the page in a minute."));
  }
}

async function paris() {
  const s = await (await fetch("data/paris.json")).json(), buttons = $("#case-days");
  const pick = (d) => {
    for (const b of buttons.children) b.setAttribute("aria-pressed", b.dataset.day === d.day);
    const text = `At ${clock(d.alarm.t, s.timezone)} the airport’s thermometer read ${deg(d.alarm.v)}. Six nearby stations read about ${deg(d.alarm.med)}. That one reading raised the day’s high from ${deg(d.alarm.without)} to ${deg(d.alarm.v)}, and the market paid out on it. Météo-France later filed a complaint about tampering.`;
    $("#case-text").textContent = text;
    strip($("#case-chart"), { points: d.points, timezone: s.timezone, name: "Charles de Gaulle", alarm: d.alarm, label: text + " Use the arrow keys to read values." });
  };
  buttons.replaceChildren(...s.days.map((d) => { const b = h("button", { type: "button" }, `${Number(d.day.slice(8))} April`); b.dataset.day = d.day; b.addEventListener("click", () => pick(d)); return b; }));
  pick(s.days[1]);
}
/** The same decision the example program makes in chain/program/src/lib.rs. */
const settle = (threshold, high, without) => ({ yes: high >= threshold, held: high >= threshold !== without >= threshold });
async function chicago() {
  const s = await (await fetch("data/chicago.json")).json(), ask = $("#threshold"), a = s.alarm;
  const text = `At ${clock(a.t, s.timezone)} one report said ${deg(a.v, true)}. The neighbours read about ${deg(a.med, true)}, and O’Hare’s next reading was back in line. With that report the day’s high is ${s.high} °F. Without it, ${s.without} °F.`;
  $("#payout-text").textContent = text;
  strip($("#payout-chart"), { points: s.points, timezone: s.timezone, fahrenheit: true, name: s.station, alarm: a, label: text + " Use the arrow keys to read values." });
  const show = () => {
    const n = Number(ask.value), { yes, held } = settle(n, s.high, s.without);
    $("#question").textContent = `Will Chicago reach ${n} °F?`; ask.setAttribute("aria-valuetext", `${n} °F`);
    const out = $("#answer"); out.className = held ? "held" : "paid";
    out.replaceChildren(icon(held ? "unusual" : "normal"), h("span", {}, h("strong", {}, held ? "Payout held" : `Paid at once: ${yes ? "yes" : "no"}`), ` ${held ? "The faulty report says yes, the rest of the day says no." : "The answer is the same with and without the faulty report."}`));
  };
  ask.addEventListener("input", show); show();
}
chicago().catch(() => $("#payout").remove());
paris().catch(() => $(".case").remove());
live(); setInterval(live, 60000);
