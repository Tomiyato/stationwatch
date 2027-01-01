import { $, WORD, clock, css, deg, h, icon, strip, svg } from "./chart.js";
let chain = null;

function spark(points) {
  const s = svg("svg", { viewBox: "0 0 200 36", preserveAspectRatio: "none", class: "spark", "aria-hidden": "true" });
  if (points.length < 2) return s;
  const vals = points.flatMap((p) => [p[1], p[2]].filter((x) => x !== null)), lo = Math.min(...vals), span = Math.max(4, Math.max(...vals) - lo), t0 = points[0][0], t1 = points.at(-1)[0];
  const d = (k) => { let out = "", pen = false; for (const p of points) { if (p[k] === null) { pen = false; continue; } out += `${pen ? "L" : "M"}${((p[0] - t0) / (t1 - t0)) * 200},${33 - ((p[k] - lo) / span) * 30}`; pen = true; } return out; };
  for (const [k, c] of [[2, "near"], [1, "ink"]]) s.append(svg("path", { d: d(k), fill: "none", stroke: css(c), "stroke-width": 1.75, "vector-effect": "non-scaling-stroke" }));
  return s;
}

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
  if (d.alarm) return `At ${clock(d.alarm.t, c.timezone)} ${c.station} read ${deg(d.alarm.v, f)} while its neighbours read about ${deg(d.alarm.med, f)}.${d.alarm.without === null ? "" : ` Without that reading the day’s high would be ${deg(d.alarm.without, f)}.`}${expected(d.alarm.market)}${d.alarm.instant ? " This is an instant alert: the next reading will confirm or withdraw it." : ""}`;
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
    h("span", { className: "status" }, icon(d.status), d.alarm?.instant ? "Sudden jump, waiting for the next reading" : d.alarm?.market?.unlikely ? "Unusual, and unlikely to the market" : WORD[d.status]),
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
