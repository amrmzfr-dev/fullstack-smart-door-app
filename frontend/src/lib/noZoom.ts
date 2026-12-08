// Stops every way of zooming the app, so it always fits the screen:
// - iPhone Safari ignores "user-scalable=no", so its pinch gestures are blocked here
// - two-finger pinch on phones (a touch with more than one finger moving)
// - laptop trackpad pinch and Ctrl + mouse wheel
// - Ctrl / Cmd with + - 0 on the keyboard
export function blockZoom(): void {
  const stop = (event: Event) => event.preventDefault();

  document.addEventListener("gesturestart", stop, { passive: false });
  document.addEventListener("gesturechange", stop, { passive: false });
  document.addEventListener("gestureend", stop, { passive: false });

  document.addEventListener(
    "touchmove",
    (event: TouchEvent) => {
      if (event.touches.length > 1) event.preventDefault();
    },
    { passive: false },
  );

  window.addEventListener(
    "wheel",
    (event: WheelEvent) => {
      if (event.ctrlKey) event.preventDefault();
    },
    { passive: false },
  );

  window.addEventListener("keydown", (event: KeyboardEvent) => {
    if ((event.ctrlKey || event.metaKey) && ["+", "-", "=", "0", "_"].includes(event.key)) {
      event.preventDefault();
    }
  });
}
