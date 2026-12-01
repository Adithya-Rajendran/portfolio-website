// The adapter of the router: the only calls of pushState and replaceState in the site, and the popstate event that the router hears.
import type { RouterHistory } from '@solidjs/router';

export function stationHistory(): RouterHistory {
  return {
    get: () => location.pathname + location.search + location.hash,
    set({ value, replace }) {
      if (replace) history.replaceState(null, '', value);
      else history.pushState(null, '', value);
    },
    init(notify) {
      const changed = () => notify();
      addEventListener('popstate', changed);
      return () => removeEventListener('popstate', changed);
    },
  };
}
