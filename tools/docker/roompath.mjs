// Where each room lives (content.json "path"): the only way to name a room in an address.
export const ROOM_PATH = { lobby: '/', about: '/about/', projects: '/portfolio/', experience: '/experience/', writing: '/blog/', comms: '/contact/' };

export function roomURL(input) {
  const url = new URL(input);
  url.searchParams.set('view', '3d');
  return url.href;
}
