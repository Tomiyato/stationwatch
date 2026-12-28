// Reads one METAR record the way the market rules do.

/** Tenths of a degree from the T group (T01390133 = 13.9 C) when present, otherwise the whole-degree body value. */
export function temperature(record) {
  const remarks = (record.rawOb ?? "").split(" RMK ")[1] ?? "";
  const m = remarks.match(/(?:^|\s)T([01])(\d{3})[01]\d{3}(?=\s|$)/);
  if (m) return (m[1] === "1" ? -1 : 1) * (Number(m[2]) / 10) || 0;
  return typeof record.temp === "number" ? record.temp : null;
}

/** Special reports (SPECI) do not count towards settlement. */
export const isRoutine = (record) => record.metarType !== "SPECI" && !/^SPECI\b/.test(record.rawOb ?? "");
