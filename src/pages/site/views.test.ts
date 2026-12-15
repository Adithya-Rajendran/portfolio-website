// Unit tests of the article views: each view that the generator writes draws the same article as the page beside it
import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import habitat from '../../../public/station/habitat.json';
import station from '../../../public/station/model.json';
import type { View } from '../../app/components/article/types.ts';
import { VIEW_FILE } from '../../app/components/article/types.ts';
import { SAMPLE, SAMPLE_HTML } from '../../app/components/article/sample.ts';
import { configurations, detector } from '../../content/experiments.ts';
import { articleHtml } from './pages.tsx';
import { ROOT } from './paths.ts';
import { files, generate, tmp, Tree } from './testing.ts';

const FIX = join(ROOT, 'tools', 'testdata', 'site');
const base = tmp('views-');
afterAll(() => rmSync(base, { recursive: true, force: true }));

function articleOf(page: string): string {
  const start = page.indexOf('<main id="page">\n') + '<main id="page">\n'.length;
  return page.slice(start, page.indexOf('\n</main>', start));
}

test('the crew drawing data agree with the station geometry and occupancy', () => {
  const { rooms, occupancy, decks } = habitat;
  const { structure, habitat: inputs } = station.inputs;
  expect(occupancy.lowerBerths + occupancy.mainBerths).toBe(inputs.crew);
  expect(Object.keys(rooms)).toEqual(Object.keys(station.inputs.rooms));
  const face = structure.liftAxis - structure.liftRadius;
  for (const key of Object.keys(rooms) as (keyof typeof rooms)[]) {
    const room = rooms[key];
    expect(room.id).toBe(station.geometry.roomIndex[key].id);
    expect(room.feature).toEqual(station.inputs.rooms[key].feature);
    for (const route of room.routes) {
      expect(route.rear[0]![1]! - room.originV).toBeCloseTo(-face);
      expect(route.room[0]).toEqual(station.inputs.rooms[key].reserve);
      expect(route.room.at(-1)).toEqual(route.gallery[0]);
      expect(route.gallery.at(-1)![1]! - room.originV).toBeCloseTo(structure.liftAxis);
      expect(route.lengthToFaces).toBeCloseTo(route.toRear + route.inside + route.toLift);
      expect(route.workPadGap).toBeGreaterThan(0);
    }
  }
  for (const deck of Object.values(decks)) {
    expect(deck.lengthToFaces).toBeCloseTo(2 * face);
    expect(Object.values(deck.areas).reduce((sum, area) => sum + area, 0)).toBeCloseTo(deck.grossArea);
    expect(deck.gaps.shell).toBeGreaterThan(0);
  }
  expect(Object.keys(decks.crew.approaches.doors)).toEqual(Object.keys(decks.crew.doors));
  expect(Object.values(decks.crew.approaches.doors).every((door) => door.fixtureGap > 0)).toBe(true);
});

describe('the views of the articles', () => {
  for (const [name, args] of Object.entries({
    real: [],
    site: ['--posts', join(FIX, 'posts'), '--projects', join(FIX, 'projects'), '--profile', join(FIX, 'profile.json')],
  })) {
    test(name + ': the views reproduce the articles and the station guide links to the engineering model', () => {
      const out = join(base, name);
      generate([...args, '--out', out]);
      const pages = files(out).filter((rel) => rel.endsWith('index.html') && rel !== 'index.html');
      expect(pages.length).toBeGreaterThan(5);
      expect(pages).toContain('station/index.html');
      for (const rel of pages) {
        if (rel === 'station/index.html') {
          const guide = new Tree(readFileSync(join(out, rel), 'utf8')).root;
          expect(guide.list('link').find((link) => link.attrs.rel === 'describedby')?.attrs.href).toBe('/station/model.json');
          const links = guide.one('main').list('a').map((a) => a.attrs.href);
          expect(links).toContain('/station/arcadia-a.pdf');
          expect(links).toContain('/station/arcadia-habitat.pdf');
          expect(links).toContain('/station/habitat.json');
          expect(links).toContain('/station/arcadia-habitat-dxf.zip');
          for (const code of [400, 401, 402, 403, 404, 411, 412, 413, 414, 415, 416]) {
            const asset = '/station/habitat/ar-' + code + '.svg';
            expect(links).toContain(asset);
            expect(readFileSync(join(ROOT, 'public', asset), 'utf8')).toContain('AR-' + code);
          }
          expect(links).toContain('/station/arcadia.glb');
          continue;
        }
        const viewRel = rel.replace(/index\.html$/, VIEW_FILE);
        const view = JSON.parse(readFileSync(join(out, viewRel), 'utf8')) as View;
        expect(articleHtml(view), viewRel).toBe(articleOf(readFileSync(join(out, rel), 'utf8')));
      }
    }, 300_000);
  }

  test('the article tables and the Markdown reproduce the measured project data', () => {
    const out = join(base, 'comparisons');
    generate(['--out', out]);
    const rows: Record<string, string[][]> = {
      'local-coding-agent-benchmarks': configurations.map((r) => [
        r.name + ' · ' + r.engine, String(r.fixes), r.minutes.toFixed(1), String(r.energy), String(r.free),
      ]),
      'driving-detection-evaluation': [
        ['Single-label NMS', detector.single.toFixed(2), '-0.70'],
        ['NMS-free head', detector.reference.toFixed(2), '0.00'],
        ['Multi-label NMS', detector.multi.toFixed(2), '+0.90'],
      ],
    };
    for (const [slug, values] of Object.entries(rows)) {
      const dir = join(out, 'portfolio', slug);
      const body = new Tree(readFileSync(join(dir, 'index.html'), 'utf8')).root.one('main').one('table');
      expect(body.one('tbody').list('tr').map((r) => r.list('td').map((c) => c.text()))).toEqual(values.map((r) => r.slice(1)));
      const markdown = readFileSync(join(dir, 'index.md'), 'utf8').split('\n').filter((s) => s.startsWith('| '));
      expect(markdown[1]).toBe('| --- |' + ' ---: |'.repeat(values[0]!.length - 1));
      expect(markdown.slice(2)).toEqual(values.map((r) => '| ' + r.join(' | ') + ' |'));
    }
  }, 300_000);

  test('the sample views draw the sample articles', () => {
    expect(SAMPLE.map(articleHtml)).toEqual(SAMPLE_HTML);
  });
});
