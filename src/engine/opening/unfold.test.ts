// Preserve the job card's lettering during the transition to a differently shaped reader.
import { Group, Mesh, Object3D, PerspectiveCamera, PlaneGeometry, Quaternion, ShaderMaterial, Sprite, SpriteMaterial, Texture, Vector2, Vector3 } from 'three';
import { expect, test, vi } from 'vitest';
import { createUnfold } from './unfold.ts';

vi.mock('../kit/index.ts', () => ({ V: (x?: number, y?: number, z?: number) => new Vector3(x, y, z) }));

test.each([[390, 844], [1440, 840]])('job card on a %i × %i display remains proportional even when a frame is skipped', (w, h) => {
  const root = new Group(), camera = new PerspectiveCamera(), page = new Sprite(new SpriteMaterial({ map: new Texture() }));
  const panel = new Mesh(new PlaneGeometry(), new ShaderMaterial());
  page.userData.size = [1.6, .64];
  root.add(page, panel);
  const value = () => ({ value: 0 });
  const unfold = createUnfold({
    root, panel, camera, anchor: new Object3D(), still: false, text: {},
    uPhone: value(), uSize: { value: new Vector2(w, h) }, uHead: value(), uOpen: value(), uFrom: value(), uReveal: value(), uVeil: value(), uGrown: value(),
    light: (fragmentShader, uniforms) => new ShaderMaterial({ fragmentShader, uniforms }),
    ramp: (t, [a, b]) => Math.min(1, Math.max(0, (t - a) / (b - a))),
    ease: (u) => u.value,
  });
  unfold.lay({
    url: '/experience/', station: { page }, foot: () => new Vector3(), facing: new Vector3(),
    sheet: { parent: null, size: [1, 1], position: new Vector3(), quaternion: new Quaternion() },
  });
  const print = panel.getObjectByName('ReadPrint')!;
  function frame(T: number) {
    panel.scale.set(w / 500, h / 500, 1);
    unfold.update({ on: true, T, t: T, dt: 1 / 30 });
    unfold.shape!(T);
    return print.getWorldScale(new Vector3());
  }
  frame(.01);
  for (const time of [.05, .1, .2, .25]) {
    const size = frame(time);
    expect(print.visible).toBe(true);
    expect(size.x / size.y).toBeCloseTo(2.5);
    expect(Math.max(print.scale.x, print.scale.y)).toBe(1);
  }
  frame(1.2);
  expect(print.visible).toBe(false);
  unfold.dispose();
  expect(page.material.opacity).toBe(1);
});
