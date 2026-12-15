// UTC on the station clocks and substitution of values on displays.
export const live = () => ({ utc: new Date(Date.now()).toISOString().slice(11, 19) });
export const fill = (str, v) => str.replace(/\{(\w+)\}/g, (_, k) => (typeof v[k] === 'number' ? v[k].toLocaleString('en-US') : v[k] ?? ''));
