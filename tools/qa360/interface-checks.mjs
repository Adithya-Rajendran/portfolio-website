// Visible controls, pointer access, trial contrast and viewport checks.
export function auditViewport() {
  const active = document.querySelector('dialog[open]') ?? document.querySelector('#pagenav:has(details[open])') ?? document;
  const controls = [];
  const issues = [];
  const overflow = Math.round(document.documentElement.scrollWidth - innerWidth);
  if (overflow > 1) issues.push('Horizontal overflow by ' + overflow + 'px');
  const targets = active.querySelectorAll('a[href], button, input:not([type=hidden]), summary, select, [role=option]');
  const visible = node => node?.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !node.closest('[inert],[hidden]');
  for (const node of targets) {
    if (!visible(node)) continue;
    const mark = node.querySelector('.point-name');
    const hitArea = visible(mark) ? mark : node.querySelector('.reticle') ?? node;
    if (!visible(hitArea)) continue;
    const r = hitArea.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    if (x < 0 || x >= innerWidth || y < 0 || y >= innerHeight) continue;
    let clipped = false;
    for (let parent = hitArea.parentElement; parent; parent = parent.parentElement) {
      const css = getComputedStyle(parent);
      if (css.overflowY === 'visible' && css.overflowX === 'visible') continue;
      const box = parent.getBoundingClientRect();
      if (css.overflowY !== 'visible' && (y < box.top || y >= box.bottom) ||
          css.overflowX !== 'visible' && (x < box.left || x >= box.right)) { clipped = true; break; }
    }
    if (clipped) continue;
    const id = node.id || node.getAttribute('data-pick') || node.getAttribute('class') || node.localName;
    const hit = document.elementFromPoint(x, y);
    const reachable = node.contains(hit);
    const box = [r.left, r.top, r.width, r.height].map(Math.round);
    controls.push({ id, box, reachable });
    if (!reachable && !node.matches(':disabled, [aria-disabled=true]')) {
      issues.push(id + ' covered by ' + (hit?.id || hit?.getAttribute('class') || hit?.localName || 'viewport'));
    }
    if (node.matches('.holo-key, .trial-projects, .room-toggle, .audio-toggle, #leave, .assembly-map a, #directory button, #directory a')) {
      if (Math.min(r.width, r.height) < 43.5) issues.push(id + ' smaller than 44px');
    }
  }
  return { controls, issues };
}

export function checkContrast(report, contrast) {
  report.labelContrast = Math.round(contrast * 100) / 100;
  if (contrast < 4.5) report.issues.push('Demo title contrast below 4.5');
}
