import * as T from "three";

const lathe = (profile, sides) =>
  new T.LatheGeometry(
    profile.map(([r, y]) => new T.Vector2(r, y)),
    sides,
  );

/** A cartridge case: rim, extractor groove, body, shoulder, neck. */
export function caseGeometry() {
  const geometry = lathe(
    [
      [0, 0],
      [0.0048, 0],
      [0.0048, 0.0012],
      [0.004, 0.0016],
      [0.0043, 0.002],
      [0.0045, 0.019],
      [0.0033, 0.022],
      [0.003, 0.028],
      [0.0026, 0.028],
      [0.0026, 0.0035],
      [0, 0.0035],
    ],
    10,
  );
  geometry.translate(0, -0.014, 0);
  return geometry;
}

/** A twelve-gauge hull: brass head, ribbed plastic, crimp blown open. */
export function hullGeometry() {
  const BRASS = [0.46, 0.31, 0.11],
    PLASTIC = [0.2, 0.012, 0.009];
  const geometry = lathe(
      [
        [0, 0],
        [0.0111, 0],
        [0.0111, 0.0016],
        [0.0102, 0.002],
        [0.0103, 0.014],
        [0.01, 0.0142],
        [0.01, 0.064],
        [0.0103, 0.066],
        [0.0093, 0.066],
        [0.0092, 0.012],
        [0, 0.012],
      ],
      14,
    ),
    { position } = geometry.attributes,
    color = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++)
    color.set(position.getY(i) < 0.0141 ? BRASS : PLASTIC, i * 3);
  geometry.setAttribute("color", new T.BufferAttribute(color, 3));
  geometry.translate(0, -0.033, 0);
  return geometry;
}
