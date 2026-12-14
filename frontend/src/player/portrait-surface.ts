import { hairStyles } from "./wardrobe.ts";
import * as T from "three";
import { skins, type FaceStyle } from "./face.ts";

// Both portrait LODs carry explicit material regions and original UVs from the baker.
// Texels and the iris follow the bind coordinates through every sculpt and animation.
export function bindPortraitSurface(
  geometry: T.BufferGeometry,
  rest: T.BufferAttribute,
) {
  const layer = geometry.getAttribute("portraitLayer");
  if (!layer || layer.count !== rest.count || !geometry.hasAttribute("uv"))
    throw Error("头模缺少分层或纹理坐标");
  const coords = new Float32Array(rest.count * 4);
  for (let i = 0; i < rest.count; i++)
    coords.set(
      [rest.getX(i), rest.getY(i), rest.getZ(i), layer.getX(i)],
      4 * i,
    );
  geometry.setAttribute("portraitRest", new T.BufferAttribute(coords, 4));
}

interface Atlases {
  soft: T.Texture;
  defined: T.Texture;
  brow: T.Texture;
}
let loading: Promise<Atlases> | undefined;
export function loadPortraitAtlases(
  inlineURL?: (name: string) => Promise<string>,
): Promise<Atlases> {
  if (loading) return loading;
  const loader = new T.TextureLoader();
  loading = Promise.allSettled(
    ["soft", "defined", "brow"].map(async (name) => {
      const url = inlineURL
        ? await inlineURL(name)
        : `./洛阳漫游资源/portrait/${name}.webp`;
      const tex = await loader.loadAsync(url);
      tex.colorSpace = name === "brow" ? T.NoColorSpace : T.SRGBColorSpace;
      tex.anisotropy = 4;
      return tex;
    }),
  ).then((results) => {
    const [soft, defined, brow] = results;
    if (
      soft.status === "fulfilled" &&
      defined.status === "fulfilled" &&
      brow.status === "fulfilled"
    )
      return { soft: soft.value, defined: defined.value, brow: brow.value };
    for (const result of results)
      if (result.status === "fulfilled") result.value.dispose();
    loading = undefined;
    throw Error("角色肤质贴图载入失败");
  });
  return loading;
}

const portraitVertex = (shader: string) =>
  "attribute vec4 portraitRest;\nvarying vec4 vPortrait; varying vec2 vAtlasUV;\n" +
  shader.replace(
    "#include <begin_vertex>",
    "#include <begin_vertex>\nvPortrait = portraitRest; vAtlasUV = uv;",
  );

const surfaceFunctions = /* glsl */ `
varying vec4 vPortrait;
varying vec2 vAtlasUV;
uniform sampler2D softAtlas;
uniform sampler2D definedAtlas;
uniform sampler2D browMask;
uniform float portraitFinish;
uniform vec4 portraitSettings; // hairline height, peak, iris radius, brow pigment
uniform float partOffset;
float bell(float x) { return exp(-x*x); }
float band(float phase) {
  return sin(phase) * (1.0 - smoothstep(.65, 3.0, fwidth(phase)));
}
float randomCell(vec2 grid) {
  vec3 h = fract(vec3(grid.xyx)*vec3(.1031,.11369,.13787));
  h += dot(h,h.yzx+19.19);
  return fract((h.x+h.y)*h.z);
}
float grain(vec2 coordinate) {
  vec2 cell=floor(coordinate), f=fract(coordinate);
  vec2 u=f*f*(3.0-2.0*f);
  float n=mix(mix(randomCell(cell),randomCell(cell+vec2(1,0)),u.x),
              mix(randomCell(cell+vec2(0,1)),randomCell(cell+vec2(1,1)),u.x),u.y);
  return (n-.5)*(1.0-smoothstep(.45,1.3,max(fwidth(coordinate.x),fwidth(coordinate.y))));
}
void shadePortrait(inout vec3 pigment, inout float surfaceRoughness) {
  vec3 p = vPortrait.xyz;
  if (vPortrait.w < .5) return;
  float x = abs(p.x);
  if (vPortrait.w < 1.5) {
    vec2 d = vec2(p.x - sign(p.x)*3.213, p.y-166.69);
    float r = length(d), iris = .61 + .19*portraitSettings.z;
    float edge = max(.013, fwidth(r)), angle = atan(d.y,d.x);
    float fibers = .45*band(37.0*angle + 13.0*r) + .22*band(63.0*angle-9.0*r);
    float rim = smoothstep(iris*.72,iris,r);
    vec3 irisTint = mix(vec3(.114,.064,.032)*(1.0+.29*fibers),vec3(.031,.020,.016),rim);
    vec3 white = mix(vec3(.72,.680,.623), vec3(.55,.41,.37), .55*smoothstep(.83,1.48,r));
    pigment = mix(irisTint,white,smoothstep(iris-edge,iris+edge,r));
    pigment = mix(vec3(.009,.007,.006),pigment,smoothstep(iris*.43-edge,iris*.43+edge,r));
    pigment *= 1.0-.27*smoothstep(-.05,.62,d.y);
    float glint = length(d-vec2(-.19,.15));
    pigment = mix(pigment,vec3(.90,.92,.90),.83*(1.0-smoothstep(.048,.110+edge*.5,glint)));
    surfaceRoughness = .30;
    return;
  }
  float front = smoothstep(6.8,10.5,p.z);
  vec3 albedo=mix(texture2D(softAtlas,vAtlasUV).rgb,texture2D(definedAtlas,vAtlasUV).rgb,portraitFinish);
  // Albedo is linear here. Preserve the player's chosen complexion and the detail
  // already registered to the actual eyelids, philtrum and lips.
  vec3 detail=clamp(albedo / vec3(.57,.362,.242), vec3(.09), vec3(1.62));
  pigment *= mix(vec3(1.0),detail,.40+.60*smoothstep(152.0,156.8,p.y));
  float nose=bell(x/1.9)*bell((p.y-163.2)/2.0)*front;
  float lips=bell(x/2.55)*bell((p.y-159.9)/.82)*front;
  surfaceRoughness=.76-.13*nose-.18*lips;
  float browU=(x-1.08)/4.96;
  float browV=(p.y-167.67)/(1.52+.22*portraitSettings.w);
  if (front>.01 && browU>0.0 && browU<1.0 && browV>0.0 && browV<1.0) {
    float hairs=texture2D(browMask,vec2(browU,browV)).r;
    pigment=mix(pigment,vec3(.035,.022,.017),front*pow(hairs,.72)*(.89+.11*portraitSettings.w));
  }
  if (p.y < 160.0) return;
  // Draw an analytic hairline across triangles and around the top of the ear.
  float a=atan(x+.0001,p.z-4.0);
  float frontal=1.0-smoothstep(.55,1.40,a);
  float line=171.65+.60*sin(2.4*a)-4.65*smoothstep(.55,1.43,a)-4.7*smoothstep(1.68,2.87,a);
  line+=1.50*bell((a-1.71)/.28)-1.22*bell((a-1.33)/.15);
  line+=frontal*(1.85*portraitSettings.x-(.35+1.16*portraitSettings.y)*bell(x/1.75));
  float edgeDistance=p.y-line;
  if(edgeDistance < -1.0) return;
  vec3 s=normalize(vec3(p.x/8.1,(p.y-168.3)/10.5,(p.z-4.0)/11.0));
  float direction=atan(s.x-.075*partOffset,.81*s.z+.59*s.y);
  float phase=direction*44.0+4.3*s.y+1.4*sin(3.0*direction+s.y);
  float locks=band(phase+2.3*sin(direction*7.0));
  float fibers=band(phase*5.0+2.6*sin(phase*1.7)+8.5*grain(vec2(direction*30.0,s.y)));
  float stray=grain(vec2(direction*116.0,s.y*6.0));
  float coverage=smoothstep(-.24,.40,edgeDistance+.33*stray+.044*fibers);
  // Exclude the pinna from the scalp tint on both levels of detail.
  coverage*=1.0-smoothstep(7.25,8.12,x)*(1.0-smoothstep(167.7,169.2,p.y))*bell((p.z-2.3)/2.45);
  float part=abs(p.x-partOffset*(1.0+.12*s.z));
  float root=.095*(1.0-smoothstep(.035,.19+max(0.0,s.y)*.06,part))*smoothstep(.0,.5,s.z+.4*s.y);
  vec3 hair=vec3(.039,.028,.022)*(1.0+.115*locks+.18*fibers+.23*stray);
  pigment=mix(pigment,mix(hair,pigment,root),coverage);
  surfaceRoughness=mix(surfaceRoughness,.69+.035*locks,coverage);
}
`;

export function portraitMaterial() {
  const soft = { value: null as T.Texture | null },
    defined = { value: null as T.Texture | null },
    finish = { value: 0.5 },
    brow = { value: null as T.Texture | null };
  const settings = { value: new T.Vector4() };
  const part = { value: 0 };
  const material = new T.MeshStandardMaterial({
    color: skins[2],
    roughness: 0.78,
    side: T.DoubleSide,
    vertexColors: true,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.browMask = brow;
    shader.uniforms.softAtlas = soft;
    shader.uniforms.definedAtlas = defined;
    shader.uniforms.portraitFinish = finish;
    shader.uniforms.portraitSettings = settings;
    shader.uniforms.partOffset = part;
    shader.vertexShader = portraitVertex(shader.vertexShader);
    shader.fragmentShader =
      surfaceFunctions +
      shader.fragmentShader.replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
      if(vPortrait.y >= 151.0) diffuseColor.rgb = diffuse;
      shadePortrait(diffuseColor.rgb, roughnessFactor);`,
      );
  };
  material.customProgramCacheKey = () => "abworld-portrait-atlas-v1";
  const update = (style: FaceStyle) => {
    material.color.set(skins[style.skin]);
    finish.value = style.gender === 1 ? 0.15 : 0.83;
    settings.value.set(
      style.hairline,
      style.hairPeak,
      style.irisSize,
      style.browWeight,
    );
    part.value = hairStyles[style.hair].part;
  };
  function setAtlases(atlases: Atlases) {
    soft.value = atlases.soft;
    defined.value = atlases.defined;
    brow.value = atlases.brow;
  }
  return { material, update, setAtlases };
}
