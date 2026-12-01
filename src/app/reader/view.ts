// The view of the article at a path, which the page generator writes beside the page, fetched once for each path.
import type { View } from '../components/article/types.ts';
import { VIEW_FILE } from '../components/article/types.ts';

const known = new Map<string, Promise<View>>();

export function viewFor(at: string): Promise<View> {
  const path = at.replace(/\/index\.html$/, '/').replace(/\/?$/, '/');
  let found = known.get(path);
  if (!found) {
    found = fetch(path.slice(1) + VIEW_FILE).then((r) => {
      if (!r.ok) throw new Error(`${path}: ${r.status}`);
      return r.json() as Promise<View>;
    });
    known.set(path, found);
    found.catch(() => { known.delete(path); });
  }
  return found;
}
