// The globals that the site and its review pages set on window for the tests.
interface Window {
  __modules?: any;
  __lobby?: any;
  __station?: import('./engine/types.ts').Station;
  __bp?: { ready(): boolean };
  stationStarted?: boolean;
  stationPlain(why: 'gl' | 'load'): void;
}

interface Navigator {
  connection?: { saveData?: boolean; effectiveType?: string; downlink?: number };
}
