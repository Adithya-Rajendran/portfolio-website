// Cycles cameras for the first live view of each project at four screen shapes.
import { Inspection, crane } from '../src/engine/room/showcase.ts';
import { tanHalf } from '../src/engine/kit/view.ts';
import studies from './studies.json' with { type: 'json' };
import scene from '../assets-src/projects/scene.json' with { type: 'json' };

const span = tanHalf(scene.fov) * 16 / 9;
const angle = (ratio) => 360 / Math.PI * Math.atan(ratio);
const frames = {
  phone: [390 / 844, 0.52, crane.fov, 1440],
  wide: [16 / 9, 2.56, scene.fov, 3072],
  pad: [1, span / tanHalf(crane.fov), crane.fov, 1536],
  book: [1.56, 1.4, angle(span / 1.4), 2304],
};
const blender = ({ x, y, z }) => [x, -z, y];
const views = {};
for (const [name, [aspect, crop, field, width]] of Object.entries(frames)) {
  const fov = Math.min(aspect <= .75 ? crane.fov : 96, angle(Math.max(tanHalf(scene.fov), span / aspect)));
  for (const key of Object.keys(studies)) {
    if (key === 'crane') continue;
    const { pos, tgt } = new Inspection(key, { fov, aspect }).pose();
    views[key + '-view-' + name] = {
      eye: blender(pos), aim: blender(tgt), angle: field, width, height: Math.round(width / crop),
    };
  }
}
process.stdout.write(JSON.stringify(views, null, 2) + '\n');
