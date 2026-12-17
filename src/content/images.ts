// Loading state for article images, covers, logos and badges.
function settled(event: Event) {
  const image = event.currentTarget as HTMLImageElement;
  image.removeAttribute('data-loading');
  image.removeEventListener('load', settled);
  image.removeEventListener('error', settled);
}

export function prepareImages(root: ParentNode) {
  for (const image of root.querySelectorAll<HTMLImageElement>('img[width][height]')) {
    if (image.complete || image.hasAttribute('data-loading')) continue;
    image.setAttribute('data-loading', '');
    image.addEventListener('load', settled);
    image.addEventListener('error', settled);
  }
}
