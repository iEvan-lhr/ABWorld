// All clock displays and lighting sample the same 1:1 server epoch.
let origin = Date.now(),
  sampled = performance.now();
export const worldNow = () => origin + performance.now() - sampled;
export function syncClock(epoch: number, roundTrip: number) {
  if (Number.isFinite(epoch)) {
    origin = epoch + roundTrip / 2;
    sampled = performance.now();
  }
}
// Approximate solar direction at Luoyang. World axes are east, up, south.
// NOAA General Solar Position Calculations, gml.noaa.gov/grad/solcalc/solareqns.PDF.
export function luoyangSun(epoch: number) {
  const dayMs = 86400000,
    date = new Date(epoch),
    year = date.getUTCFullYear();
  const yearStart = Date.UTC(year, 0, 1),
    days = (Date.UTC(year + 1, 0, 1) - yearStart) / dayMs;
  const utcMinutes = (((epoch % dayMs) + dayMs) % dayMs) / 60000;
  const g = (2 * Math.PI * ((epoch - yearStart) / dayMs - 0.5)) / days;
  const equation =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(g) -
      0.032077 * Math.sin(g) -
      0.014615 * Math.cos(2 * g) -
      0.040849 * Math.sin(2 * g));
  const decl =
    0.006918 -
    0.399912 * Math.cos(g) +
    0.070257 * Math.sin(g) -
    0.006758 * Math.cos(2 * g) +
    0.000907 * Math.sin(2 * g) -
    0.002697 * Math.cos(3 * g) +
    0.00148 * Math.sin(3 * g);
  const rad = Math.PI / 180,
    lat = 34.7 * rad,
    hour = (utcMinutes / 4 + 112.6 + equation / 4 - 180) * rad;
  const east = -Math.cos(decl) * Math.sin(hour),
    up =
      Math.sin(lat) * Math.sin(decl) +
      Math.cos(lat) * Math.cos(decl) * Math.cos(hour);
  const south =
    Math.sin(lat) * Math.cos(decl) * Math.cos(hour) -
    Math.cos(lat) * Math.sin(decl);
  return {
    east,
    up,
    south,
    altitude: Math.asin(Math.max(-1, Math.min(1, up))) / rad,
  };
}
