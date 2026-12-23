import { AnalyticLightNode, NodeUpdateType, SpotLightNode } from "three/webgpu";
import {
  Fn,
  If,
  Loop,
  cameraViewMatrix,
  directPointLight,
  float,
  int,
  normalView,
  normalWorldGeometry,
  positionWorld,
  renderGroup,
  sampler,
  smoothstep,
  texture,
  uniform,
  uniformArray,
  vec4,
  wgslFn,
} from "three/tsl";
import { LampField, NEAR, Torch } from "../light-pool.js";
import { siteGround } from "../site/material.js";

// Is the lamp in sight? Marches over the map of the level seen from above, in
// steps as long as the distance to the nearest wall. Doorways throw wedges of
// light, piers throw soft shadows, and nothing shines through a partition.
const passage = wgslFn(`
fn passage(p:vec3f,n:vec3f,lamp:vec3f,ground:texture_2d<f32>,s:sampler,frame:vec4f,inset:f32)->f32{
 let o=p.xz+n.xz*.1;
 let way=lamp.xz-o;
 let span=length(way);
 if(span<.15){return 1.;}
 let dir=way/span;
 var t=.05;
 var open=1.;
 for(var i=0;i<18;i++){
  if(t>=span-.06){break;}
  let d=textureSampleLevel(ground,s,(o+dir*t-frame.xy)*frame.zw,0.).r*3.;
  // A carved pier is thinner than its footprint: walk out of it first.
  if(d<.03&&t<inset){t+=.12;continue;}
  open=min(open,d*11./t);
  if(open<.02){return 0.;}
  t+=clamp(d,.08,1.4);
 }
 return smoothstep(0.,1.,open);
}`);

/** `far`: distance to a reflector, to the power of its decay. */
const near = (far) => far.div(far.add(NEAR));

class TorchNode extends SpotLightNode {
  static get type() {
    return "TorchNode";
  }
  setupDirect(builder) {
    const light = super.setupDirect(builder);
    const far = this.getLightVector(builder)
      .length()
      .pow(this.decayExponentNode);
    light.lightColor = light.lightColor.mul(near(far));
    return light;
  }
}

// Every bare lamp of the level goes through one loop: a fragment only pays for
// the few within reach, so ten lamps cost less than three ordinary lights.
class LampFieldNode extends AnalyticLightNode {
  static get type() {
    return "LampFieldNode";
  }
  constructor(light) {
    super(light);
    const shared = (list) => uniformArray(list).setGroup(renderGroup);
    this.place = shared(light.place);
    this.tint = shared(light.tint);
    this.axis = shared(light.axis);
    this.count = uniform(0, "int").setGroup(renderGroup);
    this.frame = uniform(siteGround.frame.value).setGroup(renderGroup);
    this.ground = texture(siteGround.texture.value);
    this.updateType = NodeUpdateType.RENDER;
  }
  update() {
    this.count.value = this.light.count;
  }
  setup(builder) {
    const { reflectedLight } = builder.context;
    const inset = builder.material.userData.site?.shell ? 0 : 0.7;
    for (const sum of [
      reflectedLight.directDiffuse,
      reflectedLight.directSpecular,
    ])
      sum.toStack();
    Fn(() => {
      Loop(
        { start: int(0), end: this.count, type: "int", condition: "<" },
        ({ i }) => {
          const place = this.place.element(i).toVar();
          const away = place.xyz.sub(positionWorld).toVar();
          const square = away.dot(away).toVar();
          If(square.lessThan(place.w.mul(place.w)), () => {
            const tint = this.tint.element(i).toVar();
            const open = float(1).toVar();
            const axis = this.axis.element(i).toVar();
            If(axis.w.greaterThan(-1), () => {
              const off = away.dot(axis.xyz).div(square.sqrt()).negate();
              open.assign(
                smoothstep(axis.w, 1, off).mul(
                  near(square.pow(tint.w.abs().mul(0.5))),
                ),
              );
            });
            // A tube under its reflector barely lights what is above it.
            If(place.w.lessThan(0), () => {
              const above = away.y.negate().div(square.sqrt());
              open.mulAssign(smoothstep(0.02, 0.5, above).mul(0.86).oneMinus());
            });
            // Unhindered lamps (muzzle flash, bounce) skip the march.
            If(tint.w.greaterThan(0).and(open.greaterThan(0.01)), () => {
              open.mulAssign(
                passage(
                  positionWorld,
                  normalWorldGeometry,
                  place.xyz,
                  this.ground,
                  sampler(this.ground),
                  this.frame,
                  float(inset),
                ),
              );
            });
            If(open.greaterThan(0.01), () => {
              const color = tint.xyz.mul(open).toVar();
              const lightVector = cameraViewMatrix
                .mul(vec4(away, 0))
                .xyz.toVar();
              If(lightVector.dot(normalView).greaterThan(0), () => {
                builder.lightsNode.setupDirectLight(
                  builder,
                  this,
                  directPointLight({
                    color,
                    lightVector,
                    cutoffDistance: place.w.abs(),
                    decayExponent: tint.w.abs(),
                  }),
                );
              });
            });
          });
        },
      );
    }, "void")();
  }
}
export function installLights(renderer) {
  renderer.library.addLight(LampFieldNode, LampField);
  renderer.library.addLight(TorchNode, Torch);
}
