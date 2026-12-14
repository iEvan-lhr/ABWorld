import type { FaceStyle } from "./face-schema.ts";

type Draft = { face: FaceStyle; preset: string };

// Store one complete draft per edit, not one sample per pointer movement.
export class FaceHistory {
  private states: Draft[];
  private cursor = 0;
  constructor(face: FaceStyle) {
    this.states = [{ face: { ...face }, preset: "" }];
  }
  get canUndo() {
    return this.cursor > 0;
  }
  get canRedo() {
    return this.cursor + 1 < this.states.length;
  }
  record(face: FaceStyle, preset: string) {
    const current = this.states[this.cursor];
    if (
      (Object.keys(face) as (keyof FaceStyle)[]).every(
        (k) => current.face[k] === face[k],
      )
    ) {
      current.preset = preset;
      return;
    }
    this.states.length = this.cursor + 1;
    this.states.push({ face: { ...face }, preset });
    if (this.states.length > 51) this.states.shift();
    this.cursor = this.states.length - 1;
  }
  step(direction: -1 | 1): Draft | undefined {
    if (direction === -1 ? !this.canUndo : !this.canRedo) return;
    this.cursor += direction;
    const state = this.states[this.cursor];
    return { face: { ...state.face }, preset: state.preset };
  }
}
