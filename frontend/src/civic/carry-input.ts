/** Pointer lock belongs to one equipped work. A failed lock still permits drag-to-look. */
export function carryInput(
  canvas: HTMLCanvasElement,
  actions: {
    look(dx: number, dy: number): void;
    place(): void;
    cancel(): void;
    turn(step: number): void;
    mode(value: "mouse" | "drag" | "touch"): void;
  },
) {
  let session: AbortController | undefined;
  let lastDevice = matchMedia("(pointer: coarse)").matches ? "touch" : "mouse";
  document.addEventListener(
    "pointerdown",
    (e) => {
      lastDevice = e.pointerType;
    },
    true,
  );
  return {
    begin() {
      const owner = new AbortController();
      session = owner;
      const { signal } = owner,
        locked = () => document.pointerLockElement === canvas;
      let hadLock = locked(),
        lastWheel = -Infinity;
      let drag:
        | { id: number; x: number; y: number; distance: number }
        | undefined;
      const touch = lastDevice === "touch" || lastDevice === "pen";
      actions.mode(touch ? "touch" : "mouse");
      canvas.focus({ preventScroll: true });
      document.addEventListener(
        "pointerlockchange",
        () => {
          if (locked()) {
            hadLock = true;
            drag = undefined;
            actions.mode("mouse");
          } else if (hadLock) actions.cancel(); // Browsers can consume Escape before the page receives it.
        },
        { signal },
      );
      const fallback = () => {
        if (!signal.aborted && !locked())
          actions.mode(touch ? "touch" : "drag");
      };
      document.addEventListener("pointerlockerror", fallback, { signal });
      document.addEventListener(
        "mousemove",
        (e) => {
          if (locked()) actions.look(e.movementX, e.movementY);
        },
        { signal },
      );
      canvas.addEventListener(
        "pointerdown",
        (e) => {
          e.preventDefault();
          e.stopImmediatePropagation();
          if (e.button === 2) {
            actions.cancel();
            return;
          }
          if (e.button !== 0 || !e.isPrimary) return;
          if (locked()) {
            actions.place();
            return;
          }
          drag = { id: e.pointerId, x: e.clientX, y: e.clientY, distance: 0 };
          canvas.setPointerCapture(e.pointerId);
          actions.mode(e.pointerType === "mouse" ? "drag" : "touch");
        },
        { capture: true, signal },
      );
      canvas.addEventListener(
        "pointermove",
        (e) => {
          if (locked() || drag?.id !== e.pointerId) return;
          const dx = e.clientX - drag.x,
            dy = e.clientY - drag.y;
          drag.distance += Math.hypot(dx, dy);
          drag.x = e.clientX;
          drag.y = e.clientY;
          actions.look(dx, dy);
        },
        { signal },
      );
      canvas.addEventListener(
        "pointerup",
        (e) => {
          if (drag?.id !== e.pointerId) return;
          const tap = drag.distance < 5 && e.pointerType === "mouse";
          drag = undefined;
          if (tap) actions.place();
        },
        { signal },
      );
      const clearDrag = () => {
        drag = undefined;
      };
      canvas.addEventListener("pointercancel", clearDrag, { signal });
      canvas.addEventListener("lostpointercapture", clearDrag, { signal });
      canvas.addEventListener(
        "wheel",
        (e) => {
          e.preventDefault();
          e.stopImmediatePropagation();
          if (e.deltaY && performance.now() - lastWheel > 70) {
            lastWheel = performance.now();
            actions.turn(Math.sign(e.deltaY));
          }
        },
        { capture: true, passive: false, signal },
      );
      window.addEventListener("blur", actions.cancel, { signal });
      document.addEventListener(
        "visibilitychange",
        () => {
          if (document.hidden) actions.cancel();
        },
        { signal },
      );
      // start() runs directly in the equip gesture, before fetching edit rights.
      if (!hadLock && !touch) {
        if (!canvas.requestPointerLock) fallback();
        else
          try {
            const pending = canvas.requestPointerLock();
            pending?.then(() => {
              if (signal.aborted && !session && locked())
                document.exitPointerLock();
            }, fallback);
          } catch {
            fallback();
          }
      }
      signal.addEventListener(
        "abort",
        () => {
          if (drag && canvas.hasPointerCapture(drag.id))
            canvas.releasePointerCapture(drag.id);
        },
        { once: true },
      );
    },
    end(keepLook: boolean) {
      session?.abort();
      session = undefined;
      if (!keepLook && document.pointerLockElement === canvas)
        document.exitPointerLock();
    },
  };
}
