// What did the market expect before a suspicious reading? Read-only, public Polymarket data.
//
// The answer is a second label on an alert. It never changes the verdict about the sensor:
// otherwise somebody could hide a raised reading by buying the outcome first.
export const MARKET = { lag: 3600, reach: 7 * 3600, unlikely: 0.05, floor: 0.005 };
const MONTHS = "january february march april may june july august september october november december".split(" ");
const agent = { "User-Agent": "stationwatch/0.1" };

export const slug = (city, day) => { const [y, m, d] = day.split("-").map(Number); return `highest-temperature-in-${city.toLowerCase().replace(/ /g, "-")}-on-${MONTHS[m - 1]}-${d}-${y}`; };

/** "48-49°F" or "48°F to 49°F" -> [48, 49]; "56°F or higher" -> [56, Infinity]; "-6°C" -> [-6, -6] */
export function span(title) {
  const m = title.match(/^(-?\d+)(?:°[CF])?(?:\s*(?:-|to)\s*(-?\d+))?/); if (!m) return null;
  const a = Number(m[1]), b = m[2] === undefined ? a : Number(m[2]);
  return /higher|above/.test(title) ? [a, Infinity] : /below|lower/.test(title) ? [-Infinity, a] : [a, b];
}

/**
 * Chance the market gave, an hour before the reading, to the reading's range or anything above it.
 * ranges: [{ lo, hi, p: [[time, price], ...] }] from low to high.
 * An outcome nobody traded has no price. Then the answer is what the priced ranges below leave over, which can only be too high.
 * Returns null when that is unknown too.
 */
export function chanceBefore(ranges, value, fahrenheit, t) {
  const x = Math.floor((fahrenheit ? (value * 9) / 5 + 32 : value) + 0.5 + 1e-9), at = ranges.findIndex((r) => x >= r.lo && x <= r.hi);
  if (at < 0) return null;
  const before = (r) => (r.p ?? []).filter(([s]) => s <= t - MARKET.lag && s >= t - MARKET.reach).at(-1);
  let prices = ranges.slice(at).map(before), sum;
  if (prices.every(Boolean)) sum = prices.reduce((s, p) => s + p[1], 0);
  else { prices = ranges.slice(0, at).map(before).filter(Boolean); if (!prices.length) return null; sum = 1 - prices.reduce((s, p) => s + p[1], 0); }
  return { chance: Math.min(1, Math.max(MARKET.floor, sum)), asOf: Math.max(...prices.map((p) => p[0])), lo: ranges[at].lo, hi: ranges[at].hi };
}

async function get(url) {
  for (let k = 0; ; k++) {
    const res = await fetch(url, { headers: agent, signal: AbortSignal.timeout(15000) }).catch(() => null);
    if (res?.ok) return res.json();
    if (res?.status === 404) return null;
    if (k === 2) throw new Error(`Polymarket answered ${res?.status ?? "nothing"}`);
    await new Promise((r) => setTimeout(r, 2000 * (k + 1)));
  }
}

/** Look up the market for one city and day. `note` says why there is no chance, if there is none. */
export async function expectation({ city, icao, day, value, t }) {
  const name = slug(city, day), url = `https://polymarket.com/event/${name}`, e = await get(`https://gamma-api.polymarket.com/events/slug/${name}`);
  if (!e?.markets?.length) return { note: "no market found" };
  if (!(e.markets[0].resolutionSource ?? "").toLowerCase().includes(icao.toLowerCase())) return { url, note: "the market names another station" };
  const fahrenheit = e.markets.some((m) => m.groupItemTitle.includes("°F"));
  const ranges = e.markets.map((m) => { const s = span(m.groupItemTitle); return s && { lo: s[0], hi: s[1], token: JSON.parse(m.clobTokenIds)[0] }; });
  if (ranges.includes(null)) return { url, note: "the market has an unknown range" };
  ranges.sort((a, b) => a.lo - b.lo);
  const x = Math.floor((fahrenheit ? (value * 9) / 5 + 32 : value) + 0.5 + 1e-9);
  const load = async (r) => { r.p = ((await get(`https://data-api.polymarket.com/v2/prices-history?token_id=${r.token}&start=${t - MARKET.reach}&end=${t}&bucket_seconds=600&limit=500`))?.data ?? []).map((q) => [q.timestamp, q.price]); };
  for (const r of ranges) if (r.hi >= x) await load(r);
  if (ranges.some((r) => r.hi >= x && !r.p.length)) for (const r of ranges) if (r.hi < x) await load(r);
  const c = chanceBefore(ranges, value, fahrenheit, t); if (!c) return { url, note: "no price before the reading" };
  return { url, chance: c.chance, asOf: c.asOf, unlikely: c.chance < MARKET.unlikely, range: [c.lo, c.hi].map((v) => (Number.isFinite(v) ? v : null)), unit: fahrenheit ? "F" : "C" };
}
