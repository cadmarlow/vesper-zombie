// Blood thrown onto the view by close kills and torn limbs, where the sensor
// of src/gpu cannot do it: painted splatters that land at once, run down a
// little and fade. DOM and CSS only; the images are drawn once per session.

const VARIANTS = 4;
let images = null;

/** One throw of blood on the glass, out of focus: torn, thick, off centre. */
function paint(seed) {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const g = canvas.getContext("2d");
  let state = seed * 9973 + 17;
  const random = () => (state = (state * 16807) % 2147483647) / 2147483647;
  const lump = (x, y, radius, alpha) => {
    const turn = random() * 6.28,
      flat = 0.45 + random() * 0.5;
    g.fillStyle = `rgba(${(34 + random() * 22) | 0}, 1, 1, ${alpha})`;
    g.beginPath();
    g.ellipse(x, y, radius, radius * flat, turn, 0, 6.29);
    g.fill();
  };
  g.filter = "blur(2.4px)";
  // It came from one side: thick where it struck, thinner and thinner along.
  const way = random() * 6.28,
    dx = Math.cos(way),
    dy = Math.sin(way);
  for (let i = 0; i < 90; i++) {
    const far = random() ** 1.7,
      wide = (random() - 0.5) * (46 + far * 60),
      x = 128 + dx * (far * 118 - 46) - dy * wide,
      y = 128 + dy * (far * 118 - 46) + dx * wide;
    lump(x, y, (1 - far) ** 1.5 * (5 + random() * 17) + 1.2, 0.5);
  }
  g.filter = "blur(1.2px)";
  for (let i = 0; i < 46; i++) {
    const a = way + (random() - 0.5) * 2.6,
      d = 30 + random() * 90;
    lump(
      128 + Math.cos(a) * d,
      128 + Math.sin(a) * d,
      0.8 + random() ** 3 * 5,
      0.75,
    );
  }
  // The thickest of it starts to run.
  g.lineCap = "round";
  for (let i = 0; i < 3; i++) {
    const x = 128 - dx * 40 + (random() - 0.5) * 50,
      y = 128 - dy * 40 + (random() - 0.5) * 30,
      long = 18 + random() * 46;
    g.strokeStyle = "rgba(44, 1, 1, 0.7)";
    g.lineWidth = 2 + random() * 3;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(
      x + 2,
      y + long * 0.5,
      x + (random() - 0.5) * 6,
      y + long,
    );
    g.stroke();
  }
  return canvas.toDataURL("image/png");
}

/** Splash `strength` (0..1) worth of blood on the view, inside `layer`. */
export function splashScreen(layer, strength = 1, bile = false) {
  if (!layer || typeof document === "undefined") return;
  images ||= Array.from({ length: VARIANTS }, (_, i) => paint(i + 1));
  const count = strength > 0.7 ? 2 : 1;
  for (let k = 0; k < count; k++) {
    const splat = document.createElement("div");
    splat.className = bile ? "screen-blood bile" : "screen-blood";
    splat.style.backgroundImage = `url(${images[Math.floor(Math.random() * VARIANTS)]})`;
    // Toward the edges: the crosshair stays readable.
    const side = Math.random() < 0.5 ? -1 : 1;
    splat.style.setProperty("--x", `${50 + side * (18 + Math.random() * 28)}%`);
    splat.style.setProperty("--y", `${22 + Math.random() * 46}%`);
    splat.style.setProperty(
      "--size",
      `${((22 + Math.random() * 20) * (0.7 + strength * 0.4)).toFixed(1)}vmin`,
    );
    splat.style.setProperty("--tilt", `${((Math.random() - 0.5) * 50) | 0}deg`);
    splat.style.setProperty("--alpha", (0.36 + strength * 0.36).toFixed(2));
    layer.append(splat);
    setTimeout(() => splat.remove(), 2700);
  }
  while (layer.querySelectorAll(".screen-blood").length > 4)
    layer.querySelector(".screen-blood").remove();
}
