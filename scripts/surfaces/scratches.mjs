// Random scratches as stroke paths (see Sheet.strokes), all in millimetres.
import { random } from "./sheet.mjs";

// `along` is the share that follows the x axis more or less, `bent` the share
// that is visibly curved. Most are short and thin, a few are long and deep.
export function scratches(
  s,
  seed,
  count,
  {
    length: [short, long],
    width: [thin, thick],
    along = 0.3,
    bent = 0.2,
    taper = 0.7,
  },
) {
  const r = random(seed),
    wide = s.metres * 1000,
    tall = wide * (s.h / s.w);
  return Array.from({ length: count }, () => {
    let x = r() * wide,
      y = r() * tall,
      a = r() < along ? (r() - 0.5) * 0.6 : r() * 6.28;
    const run = short + (long - short) * r() ** 3,
      turn = (r() - 0.5) * (r() < bent ? 0.5 : 0.05),
      radius = thin + (thick - thin) * r() ** 2,
      path = [];
    for (let n = 0; n <= 8; n++) {
      path.push([
        x,
        y,
        radius * Math.sin((Math.PI * (n + 0.6)) / 9.2) ** taper,
      ]);
      a += turn;
      x += (Math.cos(a) * run) / 8;
      y += (Math.sin(a) * run) / 8;
    }
    return path;
  });
}
