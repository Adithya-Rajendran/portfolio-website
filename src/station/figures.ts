// Steady rotation and one-orbit energy, battery and radiator balances.
export interface Assumptions {
  radius: number;
  g0: number;
  stance: number;
  walkSpeed: number;
  sunMin: number;
  eclipseMin: number;
  supply: number;
  storage: number;
  recovery: number;
  load: number;
  extraHeat: number;
  rejection: number;
  panelK: number;
  sinkK: number;
}

export const controls = {
  rpm: { min: 0, max: 3, step: .05 },
  extraKW: { min: 0, max: 750, step: 5 },
  sinkK: { min: 210, max: 290, step: 1 },
} as const;

export function rotation(data: Pick<Assumptions, 'radius' | 'g0' | 'stance' | 'walkSpeed'>, rpm: number) {
  const omega = Math.PI * rpm / 30;
  const factor = omega ** 2 / data.g0;
  return {
    floor: factor * data.radius,
    head: factor * (data.radius - data.stance),
    speed: omega * data.radius,
    coriolis: 2 * data.walkSpeed * omega,
  };
}

export function balances(data: Assumptions, extra: number, wingOut: boolean, panelOut: boolean, sink = data.sinkK) {
  const load = data.load + extra;
  const battery = load * data.eclipseMin / 60;
  const need = load * data.sunMin / 60 + battery / data.recovery;
  const supply = data.supply * (wingOut ? 0.75 : 1);
  const thermal = (data.panelK ** 4 - sink ** 4) / (data.panelK ** 4 - data.sinkK ** 4);
  const cooling = data.rejection * thermal * (panelOut ? 0.75 : 1);
  const margin = (capacity: number, used: number) => ({ capacity, used, delta: capacity - used });
  const limits = {
    power: margin(supply, need),
    battery: margin(data.storage, battery),
    heat: margin(cooling, load + data.extraHeat),
  };
  const max = Math.min(supply * 60 / (data.sunMin + data.eclipseMin / data.recovery),
    data.storage * 60 / data.eclipseMin, cooling - data.extraHeat);
  return { limits, max, load };
}

export const fixed = (number: number, digits = 1) => number.toFixed(digits);
export const signed = (number: number) => (number < 0 ? '−' : '+') + fixed(Math.abs(number));
export const metrics = { power: ['Orbit energy', 'kWh'], battery: ['Eclipse storage', 'kWh'], heat: ['Heat rejection', 'kW'] } as const;

export function assessment(max: number, load: number) {
  const room = max - load;
  if (max < 0) return 'External heat alone exceeds cooling capacity.';
  return room >= 0 ? Math.floor(room) + ' kW left for experiments.' : 'Reduce demand by at least ' + Math.ceil(-room) + ' kW.';
}

export function curve(data: Assumptions) {
  return Array.from({ length: 61 }, (_, i) => {
    const x = i * 5, y = 144 - rotation(data, i / 20).floor * 60;
    return (i ? 'L' : 'M') + x + ',' + fixed(y, 2);
  }).join(' ');
}
