// The shared dimensions of the station reader before and after the room appears.
export function readerBounds(width: number, height: number) {
  const phone = width <= 720, short = height <= 525, compact = height < 800, inset = Math.round(height * .06);
  const bottom = short || phone ? 12 : compact ? 52 : Math.max(56, inset);
  const top = short ? 56 : phone ? 61 : compact ? 56 : Math.max(64, inset);
  const w = Math.round(phone ? width - 12 : short ? width - 34 : width * (width <= 1100 ? .90 : .88));
  return { top, w, h: Math.max(104, Math.round(height - top - bottom)), bottom };
}

export function readerFrame(width: number, box: { top: number; w: number; h: number }) {
  const left = Math.round((width - box.w) / 2);
  return { width: box.w, height: box.h, transform: `translate(${left}px, ${box.top}px)`, reveal: 1 };
}
