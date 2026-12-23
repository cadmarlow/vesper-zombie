import * as T from "three";
import { worldSurface } from "../../surfaces.js";

// Meter-scale scans supply the fine surface. Joints, leaking pipes and the
// tide line stay aligned when separate wall sections meet at a doorway.
export function finish(name, color, size, kind, roughness = 0.93) {
  const m = worldSurface(name, color, size, { roughness, metalness: 0.03 });
  const base = m.onBeforeCompile;
  m.customProgramCacheKey = () => "ward-" + kind;
  m.onBeforeCompile = (shader) => {
    base(shader);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
 vec3 q=vWeatherPosition;
 vec2 panel=vec2(q.x+q.z,q.y);
 float stain=weatherNoise(panel*vec2(4.,.68))*.48+weatherNoise(panel*vec2(23.,2.8))*.24+weatherNoise(panel*vec2(1.,.62))*.28;
 float wet=0.;
 float seam=0.;
 ${
   kind === "wall"
     ? `
 float rot=smoothstep(.57,.84,stain+max(0.,q.y-2.65)*.18+max(0.,.53-q.y)*.45);
 float peel=smoothstep(.57,.665,stain+weatherNoise(panel*51.)*.08);
 vec3 paint=mix(vec3(.24,.50,.44),vec3(.98,.95,.81),step(1.47,q.y));
 diffuseColor.rgb*=mix(paint,vec3(.53,.44,.33),peel*.75);
 diffuseColor.rgb*=mix(vec3(1.),vec3(.19,.15,.115),rot);
 diffuseColor.rgb*=.55+.45*smoothstep(.02,.38,min(q.y,3.35-q.y));
 `
     : kind === "floor"
       ? `
 vec2 sq=q.xz/.46;
 vec2 border=abs(fract(sq)-.5);
 float edge=max(border.x,border.y);
 float fw=clamp(fwidth(edge)*.65,.001,.1);
 seam= smoothstep(.493-fw,.493+fw,edge);
 float noiseFloor=weatherNoise(q.xz*1.6)*.52+weatherNoise(q.xz*.53)*.32+weatherNoise(q.xz*13.)*.16;
 wet=smoothstep(.45,.54,noiseFloor);
 diffuseColor.rgb*=mix(.53,1.05,weatherNoise(floor(sq)*7.73))*(1.-seam*.82)*(1.-wet*.57);
 // Abraded guidance strip, worn through to tile along the traffic lane.
 float stripe=step(abs(abs(q.x)-1.33),.033)*step(-8.8,q.z)*(1.-smoothstep(.42,.66,noiseFloor));
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.42,.32,.14),stripe*.66);
 `
       : `
 vec2 grid=abs(fract(q.xz/vec2(.6,1.2))-.5);
 seam=smoothstep(.483,.497,max(grid.x,grid.y));
 diffuseColor.rgb*=(1.-seam*.88)*(.54+.5*stain);
 `
 }
 `,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
 roughnessFactor=mix(roughnessFactor,.115,wet*(1.-seam));`,
      );
  };
  return m;
}

export function printMaterial(width, height, draw, cutout = false) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext("2d"));
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 8;
  return new T.MeshStandardMaterial({
    map,
    roughness: 0.72,
    alphaTest: cutout ? 0.25 : 0,
  });
}

export function plaque(
  text,
  accent = "#d3d4c8",
  dark = "#1a3534",
  height = 128,
) {
  return printMaterial(768, height, (c) => {
    c.fillStyle = dark;
    c.fillRect(0, 0, 768, height);
    c.strokeStyle = accent;
    c.lineWidth = 3;
    c.strokeRect(7, 7, 754, height - 14);
    c.fillStyle = accent;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.font =
      "bold " + Math.floor(height * 0.6) + 'px "Barlow Condensed", sans-serif';
    c.fillText(text, 384, height * 0.49, 700);
    for (const x of [19, 749])
      for (const y of [19, height - 19]) {
        c.fillStyle = "#68655b";
        c.beginPath();
        c.arc(x, y, 4, 0, 7);
        c.fill();
      }
  });
}

export function bloodPrint(random, wall = false) {
  const m = printMaterial(
    1024,
    512,
    (c) => {
      function dot(x, y, w, h, alpha = 1) {
        c.fillStyle =
          "rgba(" + Math.floor(43 + 38 * random()) + ",8,6," + alpha + ")";
        c.beginPath();
        c.ellipse(x, y, w, h, 0, 0, 7);
        c.fill();
      }
      if (wall) {
        for (let k = 0; k < 6; k++) {
          let x = 180 + random() * 640,
            y = 110 + random() * 152;
          dot(x, y, 32, 39);
          for (let i = 0; i < 5; i++) {
            const len = 30 + random() * 54;
            for (let j = 0; j < len; j += 3)
              dot(
                x - 28 + i * 14 + (i - 2) * j * 0.12,
                y - 18 - j,
                3 + random() * 4,
                6,
              );
          }
          for (let i = 0; i < 12; i++) {
            let len = random() * 214;
            for (let j = 0; j < len; j += 2)
              dot(x - 26 + i * 4.4, y + j, random() * 2.2, 3, 0.6);
          }
        }
      } else {
        for (let k = 0; k < 200; k++) {
          const x = random() * 890 + 65;
          dot(
            x,
            240 + Math.sin(x * 0.007) * 55 + (random() - 0.5) * 122,
            18 + random() * 85,
            2 + random() * 11,
            0.87,
          );
        }
      }
      for (let k = 0; k < 2100; k++) {
        const r = Math.pow(random(), 6) * 10 + 0.7;
        dot(
          18 + random() * 988,
          255 + (random() + random() - 1) * 236,
          r,
          r * (0.5 + random()),
        );
      }
    },
    true,
  );
  m.roughness = 0.32;
  return m;
}
