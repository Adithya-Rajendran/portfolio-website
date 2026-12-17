// Tests for the room labels on the arrival pictures.
import { expect, test } from 'vitest';
import { markerLabel, sign, spokenSign } from '../app/components/points.ts';
import { previewLabels, previewPoint } from './guidance.ts';
import { placeLabels, roomMargins } from './labels.ts';
import { doorRoutes, roomCodes } from '../content/locations.ts';

test('the two doors offer every room once beside the station design', () => {
  const lobby = previewLabels('lobby', 1366, 768);
  expect(lobby.map(({ pick }) => sign(pick))).toEqual(['About', 'Projects', 'Station design']);
  expect(lobby.flatMap(({ pick }) => doorRoutes(pick.stops)).sort()).toEqual(Object.keys(roomCodes).filter((id) => id !== 'lobby').sort());
  expect(doorRoutes(['projects', 'writing', 'about', 'experience', 'comms'])).toEqual(['about', 'experience', 'comms']);
  expect(previewPoint('lobby', 'STATION DESIGN').path).toBe('/station/');
  expect(previewPoint('projects', 'robot-scene-memory').path).toBe('/portfolio/robot-scene-memory/');
  expect(sign(previewPoint('writing', 'CATALOGUE'))).toBe('All notes');
  expect(sign(previewPoint('comms', 'CONTACT'))).toBe('Get in touch');
});

test('the Library catalogue keeps its click target as the camera follows the pointer', () => {
  const [entry] = previewLabels('writing', 1536, 864);
  const projected = [[649, 734], [768, 683], [870, 634]];
  for (const [x, y] of projected) {
    const [tag] = placeLabels('writing', 1536, 864, true, [{ ...entry!, x: x!, y: y! }]);
    expect(tag).toEqual(entry!.spot);
    expect(tag!.y + 22).toBeLessThan(y!);
  }
});

test('the same name and result identify a marker on the picture and in the live room', () => {
  const design = previewPoint('lobby', 'STATION DESIGN');
  expect(markerLabel(design)).toBe('Station design 30 drawings');
  expect(spokenSign(design)).toBe(markerLabel(design));
  const camera = previewPoint('projects', 'robot-scene-memory');
  expect(markerLabel(camera)).toBe('Object memory 12-photo pilot');
  expect(spokenSign({ ...camera, name: 'ROBOT SCENE-MEMORY' })).toBe('Object memory 12-photo pilot · ROBOT SCENE-MEMORY');
  expect(spokenSign(previewPoint('lobby', 'LAB ROUTE'))).toBe('Projects');
});

for (const [w, h] of [[320, 568], [320, 880], [390, 844], [568, 320], [844, 390], [1024, 768], [1366, 768], [1920, 1080], [3440, 1440]]) {
  test('arrival labels fit and stay separated at ' + w + ' × ' + h, () => {
    for (const room of Object.keys(roomCodes)) {
      const { pinW, pinH, foot, top } = roomMargins(room, w, h);
      const pins = previewLabels(room, w, h);
      expect(pins.length, room).toBeGreaterThan(0);
      if (room === 'projects' && h > 500) expect(pins.length).toBe(5);
      for (const [i, { spot, pick, x, box }] of pins.entries()) {
        expect(sign(pick).length).toBeGreaterThan(2);
        if (pick.kind === 'contact') {
          expect(x).toBeCloseTo(box.x - box.width / 2);
          expect(spot.x + pinW / 2 + 12).toBeLessThanOrEqual(x);
        }
        expect(spot.x).toBeGreaterThanOrEqual(pinW / 2);
        expect(spot.x).toBeLessThanOrEqual(w - pinW / 2);
        expect(spot.y).toBeGreaterThanOrEqual(top + pinH / 2);
        expect(spot.y).toBeLessThanOrEqual(h - foot - pinH / 2);
        for (const prev of pins.slice(0, i)) {
          const dx = Math.abs(spot.x - prev.spot.x), dy = Math.abs(spot.y - prev.spot.y);
          expect(dx >= pinW || dy >= pinH, room + ' ' + pick.name + ' with ' + prev.pick.name).toBe(true);
        }
      }
    }
  });
}
