import * as T from "three";
import { type FaceStyle } from "./face-schema.ts";
import { groomHair } from "./hair-mesh.ts";
import { tailorOutfit } from "./clothing-mesh.ts";

const hairMaterial = new T.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.71,
  side: T.DoubleSide,
});
const fabric = new T.MeshLambertMaterial({
  vertexColors: true,
  side: T.DoubleSide,
});

hairMaterial.onBeforeCompile = (shader) => {
  shader.vertexShader =
    "attribute float detailMask; varying vec3 vGroom;\n" +
    shader.vertexShader.replace(
      "#include <begin_vertex>",
      "#include <begin_vertex>\nvGroom=vec3(uv,detailMask);",
    );
  shader.fragmentShader =
    "varying vec3 vGroom;\n" +
    shader.fragmentShader.replace(
      "#include <color_fragment>",
      `#include <color_fragment>
    float phase = 6.2831853*(vGroom.x*53.0+.78*sin(vGroom.y*4.7)+.38*sin(vGroom.x*37.7+vGroom.y*6.0));
    float detail = 1.0-smoothstep(.7,3.0,fwidth(phase));
    diffuseColor.rgb *= 1.0+.17*sin(phase)*detail*vGroom.z;`,
    );
};
hairMaterial.customProgramCacheKey = () => "abworld-groom-weave-v1";
fabric.onBeforeCompile = (shader) => {
  shader.vertexShader =
    "attribute float detailMask; varying vec4 vCloth;\n" +
    shader.vertexShader.replace(
      "#include <begin_vertex>",
      "#include <begin_vertex>\nvCloth=vec4(position,detailMask);",
    );
  shader.fragmentShader =
    "varying vec4 vCloth;\n" +
    shader.fragmentShader.replace(
      "#include <color_fragment>",
      `#include <color_fragment>
    vec2 warp=vec2(vCloth.x+.65*vCloth.z,vCloth.y)*12.5;
    float grain=sin(warp.x+.16*sin(warp.y))*sin(warp.y)*(1.0-smoothstep(.65,2.9,max(fwidth(warp.x),fwidth(warp.y))));
    diffuseColor.rgb *= 1.0+.041*grain;
    vec2 grid=vec2(vCloth.x+.53*vCloth.z,vCloth.y)*.30;
    vec2 tile=abs(fract(grid)-.5);
    float dist=abs(tile.x+tile.y-.36);
    float aa=max(fwidth(grid.x),fwidth(grid.y));
    float motif=(1.0-smoothstep(.022,.047+aa*.40,dist))*(1.0-smoothstep(.15,.40,aa));
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.61,.45,.25),.32*motif*vCloth.w);`,
    );
};
fabric.customProgramCacheKey = () => "abworld-cloth-weave-v1";

// Both fitting room and street attach the very same meshes in bind space.
export function adornments(f: FaceStyle, actor: T.SkinnedMesh, light = false) {
  const groom = new T.Mesh(groomHair(f.hair, light), hairMaterial);
  actor.skeleton.bones[1].add(groom);
  const garment = new T.SkinnedMesh(tailorOutfit(f, light), fabric);
  actor.add(garment);
  garment.bind(actor.skeleton, actor.bindMatrix);
  garment.boundingSphere = new T.Sphere(new T.Vector3(0, 90, 0), 120);
  const fit = (face: FaceStyle) => {
    groom.scale.x =
      1 +
      0.19 * face.width +
      0.055 * face.temple -
      (face.gender === 1 ? 0.035 : 0);
    groom.position.z = 0.22 * face.foreheadSlope;
  };
  fit(f);
  return {
    fit,
    dispose: () => {
      groom.removeFromParent();
      garment.removeFromParent();
      groom.geometry.dispose();
      garment.geometry.dispose();
    },
  };
}
