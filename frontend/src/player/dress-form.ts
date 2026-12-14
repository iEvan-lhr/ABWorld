// Tailor's half-width and front/back depths, in centimetres from the bind-pose torso.
// Use a smooth dress form around the body so the lapels and yoke follow the same surface.
const sections = [
  [92, 17.1, 12.6, 13],
  [99, 16.5, 12.2, 12.2],
  [104, 15.7, 11.9, 10.8],
  [111, 14.9, 11.6, 10.0],
  [117, 15.5, 12.5, 10.4],
  [124, 17.1, 13.5, 11.5],
  [130, 18.4, 14, 12.1],
  [136, 20.3, 12.5, 12.2],
  [142, 21.1, 10.5, 10.7],
  [145, 19.8, 9.4, 9.5],
  [148, 16.5, 8.0, 8.1],
  [150, 12.6, 7.3, 6.7],
  [151.5, 8.9, 7.2, 5.3],
  [153, 6.3, 7.6, 4.8],
];
export function formRadius(angle: number, height: number) {
  let row = 0;
  while (row < sections.length - 2 && height > sections[row + 1][0]) row++;
  const low = sections[row],
    high = sections[row + 1];
  const t = Math.max(0, Math.min(1, (height - low[0]) / (high[0] - low[0])));
  const cosine = Math.cos(angle),
    depth = cosine >= 0 ? 2 : 3;
  const w = low[1] + t * (high[1] - low[1]),
    d = low[depth] + t * (high[depth] - low[depth]);
  return 1 / Math.hypot(Math.sin(angle) / w, cosine / d);
}
