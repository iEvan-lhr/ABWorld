import * as T from "three";
import type { Bytes, PackedAttribute, PackedGeometry } from "./types.ts";

export function from64(data: Bytes): Uint8Array<ArrayBuffer> {
  if (typeof data !== "string") return data;
  return Uint8Array.from(atob(data), (ch) => ch.charCodeAt(0));
}
const arrays = { Float32Array, Uint8Array, Uint16Array, Uint32Array };
const names: Record<string, string> = {
  POSITION: "position",
  NORMAL: "normal",
  TEXCOORD_0: "uv",
  COLOR_0: "color",
  JOINTS_0: "skinIndex",
  WEIGHTS_0: "skinWeight",
  PORTRAIT_LAYER: "portraitLayer",
};
function attribute([kind, size, raw, normalized]: PackedAttribute) {
  const bytes = from64(raw),
    Ctor = arrays[kind];
  return new T.BufferAttribute(
    new Ctor(
      bytes.buffer,
      bytes.byteOffset,
      bytes.byteLength / Ctor.BYTES_PER_ELEMENT,
    ),
    size,
    !!normalized,
  );
}
export function geoFrom(data: PackedGeometry) {
  const geometry = new T.BufferGeometry();
  for (const [key, packed] of Object.entries(data.attrs)) {
    if (Object.hasOwn(names, key))
      geometry.setAttribute(names[key], attribute(packed));
  }
  if (data.indices) geometry.setIndex(attribute(data.indices));
  return geometry;
}
