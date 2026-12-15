// The clock exhibit camera arc and the visible percentage of its silhouette every 5% of the way.
const degree = Math.PI / 180;

export const clockAim: [number, number, number] = [4.094418, .8935, -2.313778];
export const clockVisible: readonly number[] = [0, 0, 0, 0, 0, 0, 9, 20, 31, 41, 51, 62, 73, 83, 91, 99, 100, 100, 100, 100, 100];

export function visibility(at: number) {
  const position = Math.min(1, Math.max(0, at)) * (clockVisible.length - 1);
  const i = Math.floor(position), t = position - i;
  return Math.round((1 - t) * clockVisible[i] + t * clockVisible[Math.ceil(position)]);
}

export function clockEye(at: number): [number, number, number] {
  const angle = (10 + 43 * at) * degree;
  return [4.093784 + 2.16 * Math.cos(angle), 1.22 + .22 * at, -2.315138 + 2.16 * Math.sin(angle)];
}

export function clockFov(aspect: number): number {
  return Math.max(29, 2 * Math.atan(Math.tan(16.5 * degree) / aspect) / degree);
}
