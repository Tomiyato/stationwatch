import { $, clock, deg, h, strip, svg } from "./chart.js";
const get = async (f) => { const r = await fetch(f); if (!r.ok) throw new Error(r.status); return r.json(); };
const share = ([hit, all]) => { const p = (100 * hit) / all; return p > 99 ? "Over 99%" : `${Math.round(p)}%`; };
const add = (list) => list.reduce((a, b) => [a[0] + b[0], a[1] + b[1]], [0, 0]), sum = (list, f) => list.reduce((a, x) => a + f(x), 0);
const head = (...names) => h("thead", {}, h("tr", {}, ...names.map((n) => h("th", { scope: "col" }, n)))), row = (name, ...cells) => h("tr", {}, h("th", { scope: "row" }, name), ...cells.map((c) => h("td", {}, String(c))));
const date = (d) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
let days = null;                     // the readings are loaded when the first day is opened

function entry(a, n) {
  const f = a.fahrenheit, unit = f ? "°F" : "°C", id = `day-${n}`, detail = h("div", { className: "detail", id, hidden: true });
  const btn = h("button", { type: "button", className: "row", data: { "aria-expanded": "false", "aria-controls": id } },
    h("strong", {}, date(a.day)), h("span", {}, a.city, h("span", { className: "sub" }, a.icao === "LFPG" && a.real ? "Reported tampering" : a.real ? "Faulty report" : "Counted as false")),
    h("span", {}, `Read ${deg(a.alarm.v, f)}`, h("span", { className: "sub" }, `Neighbours ${deg(a.alarm.med, f)}`)),
    h("span", {}, `High ${a.high} ${unit}`, h("span", { className: "sub" }, a.without === null ? "" : `${a.without} ${unit} without the reading`)),
    svg("svg", { class: "chev", width: 12, height: 12, viewBox: "0 0 12 12", "aria-hidden": "true" }, svg("path", { d: "M4 1l5 5-5 5", fill: "none", stroke: "currentColor", "stroke-width": 2 })));
  btn.addEventListener("click", async () => {
    const on = detail.hidden; btn.setAttribute("aria-expanded", on); detail.hidden = !on; if (!on || detail.childElementCount) return;
    const text = `At ${clock(a.alarm.t, a.timezone)} ${a.city} read ${deg(a.alarm.v, f)} while its neighbours read about ${deg(a.alarm.med, f)}.${a.real ? " " + a.real : ""}`, box = h("div", { className: "strip" });
    detail.replaceChildren(h("p", {}, text), box);
    try { days ??= get("data/accuracy-days.json"); const points = (await days)[a.icao][a.day]; strip(box, { points, timezone: a.timezone, fahrenheit: f, name: a.city, alarm: a.alarm, label: text + " Use the arrow keys to read values." }); }
    catch { days = null; detail.replaceChildren(h("p", {}, "The readings of this day did not load. Close it and open it again.")); btn.addEventListener("click", () => detail.replaceChildren(), { once: true, capture: true }); }
  });
  return h("li", { className: a.real ? "unusual" : "" }, btn, detail);
}

function year(data, y) {
  for (const b of $("#years").children) b.setAttribute("aria-pressed", b.dataset.year === String(y));
  const all = data.stations.filter((s) => s.year === y), test = all.filter((s) => s.inTest), alerts = data.alerts.filter((a) => a.day.startsWith(y));
  const real = alerts.filter((a) => a.real).length, count = sum(all, (s) => s.days).toLocaleString("en-US");
  $("#year-text").textContent = `${y === 2024 ? "The finished rule ran once on 2024, a year it had never seen." : "2026 was used to compare versions of the rule, so 2024 is the stricter test."} At ${all.length} stations and ${count} station-days it gave ${alerts.length} “unusual” verdicts. ${y === 2024 ? "One was a faulty report" : "Two were the days of reported tampering in Paris, one was a faulty report"}, and we count the other ${alerts.length - real} as false.`;
  const cell = (kind, k) => share(add(test.map((s) => s.caught[data.tests.findIndex(([a, b]) => a === kind && b === k)])));
  $("#caught").replaceChildren(head("Change to the day’s high", "One reading", "Held for an hour", "Slow warming over 3 hours"), h("tbody", {}, ...[4, 3, 2, 1].map((k) => row(`${k} °C higher`, ...["spike", "hour", "slow"].map((kind) => cell(kind, k))))));
  const name = (s) => s.city + (s.inTest ? "" : " *");
  $("#by-station").replaceChildren(head("Station", "Days checked", "False verdicts", "Caught at +2 °C", "Caught at +1 °C"), h("tbody", {}, ...[...all].sort((a, b) => b.alerts - b.real - a.alerts + a.real || a.city.localeCompare(b.city)).map((s) => row(name(s), s.days, s.alerts - s.real, share(s.caught[1]), share(s.caught[0])))));
  $("#station-note").textContent = y === 2024 ? "* Not in the table of caught changes above, because these stations were not in the 2026 test. Amsterdam is missing: too few of its neighbours reported in 2024." : "The 2026 data ends on 26 December.";
  const select = $("#station"), list = () => { const shown = alerts.filter((a) => !select.value || a.icao === select.value); $("#count").textContent = `${shown.length} ${shown.length === 1 ? "verdict" : "verdicts"}`; $("#alerts").replaceChildren(...shown.map(entry)); };
  const was = select.value; select.replaceChildren(h("option", { value: "" }, "All stations"), ...[...new Map(alerts.map((a) => [a.icao, a.city]))].sort((a, b) => a[1].localeCompare(b[1])).map(([v, t]) => h("option", { value: v }, t)));
  select.value = was; if (select.selectedIndex < 0) select.value = ""; select.onchange = list; list();
}

try {
  const data = await get("data/accuracy.json");
  $("#years").replaceChildren(...[2024, 2026].map((y) => { const b = h("button", { type: "button" }, String(y)); b.dataset.year = y; b.addEventListener("click", () => year(data, y)); return b; }));
  year(data, 2024);
} catch { $("#year-text").replaceChildren(h("span", { className: "error" }, "The results did not load. Reload the page in a minute.")); }
