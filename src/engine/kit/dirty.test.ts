// Unit tests of Recorder: the first drawing is whole, the same drawing is clean, and a changed call gives the bounds of its old and new forms.
import { describe, expect, it } from 'vitest';
import { Recorder } from './dirty.ts';

function fake() {
  const calls: string[] = [];
  const ctx = {
    font: '10px sans', fillStyle: '#000', strokeStyle: '#000', textAlign: 'left', textBaseline: 'middle', letterSpacing: '0px', globalAlpha: 1, lineWidth: 1, globalCompositeOperation: 'source-over',
    fillRect(...a: number[]) { calls.push('fillRect' + a.join(',')); },
    fillText(s: string) { calls.push('fillText' + s); },
    measureText(s: string) { return { actualBoundingBoxLeft: 0, actualBoundingBoxRight: s.length * 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 }; },
    beginPath() {}, moveTo() {}, lineTo() {}, arc() {}, fill() {}, stroke() {},
    drawImage() {},
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
}

function draw(c: CanvasRenderingContext2D, clock: string, dot = 10) {
  c.fillStyle = '#020c14'; c.fillRect(0, 0, 200, 100);
  c.fillStyle = '#fff'; c.fillText('TITLE', 10, 20); c.fillText(clock, 50, 60);
  c.beginPath(); c.arc(dot, 90, 5, 0, 7); c.fill();
}

describe('Recorder', () => {
  it('forwards the calls and gives the whole canvas for the first drawing', () => {
    const { ctx, calls } = fake(), r = new Recorder(ctx, 200, 100);
    draw(r.c, '12:00');
    expect(calls).toEqual(['fillRect0,0,200,100', 'fillTextTITLE', 'fillText12:00']);
    expect(r.take()).toEqual({ x: 0, y: 0, w: 200, h: 100 });
  });

  it('gives nothing for the same drawing', () => {
    const { ctx } = fake(), r = new Recorder(ctx, 200, 100);
    draw(r.c, '12:00'); r.take();
    draw(r.c, '12:00');
    expect(r.take()).toBeNull();
  });

  it('gives the bounds of a changed text, old and new', () => {
    const { ctx } = fake(), r = new Recorder(ctx, 200, 100);
    draw(r.c, '12:00'); r.take();
    draw(r.c, '12:00:01');
    const d = r.take()!;
    expect(d.x).toBeLessThanOrEqual(50 - 4);
    expect(d.x + d.w).toBeGreaterThanOrEqual(50 + 80 + 4);
    expect(d.y).toBeLessThanOrEqual(60 - 8 - 4);
    expect(d.y + d.h).toBeGreaterThanOrEqual(60 + 2 + 4);
    expect(d.y).toBeGreaterThan(20);
  });

  it('counts a change of state as a change of the call', () => {
    const { ctx } = fake(), r = new Recorder(ctx, 200, 100);
    draw(r.c, '12:00'); r.take();
    r.c.fillStyle = '#020c14'; r.c.fillRect(0, 0, 200, 100);
    r.c.fillStyle = '#f00'; r.c.fillText('TITLE', 10, 20); r.c.fillText('12:00', 50, 60);
    r.c.beginPath(); r.c.arc(10, 90, 5, 0, 7); r.c.fill();
    const d = r.take()!;
    expect(d.y).toBeLessThanOrEqual(20 - 8 - 4);
    expect(d.y + d.h).toBeGreaterThanOrEqual(60 + 2 + 4);
  });

  it('gives the bounds of a moved path', () => {
    const { ctx } = fake(), r = new Recorder(ctx, 200, 100);
    draw(r.c, '12:00'); r.take();
    draw(r.c, '12:00', 40);
    const d = r.take()!;
    expect(d.x).toBeLessThanOrEqual(10 - 5 - 2);
    expect(d.x + d.w).toBeGreaterThanOrEqual(40 + 5 + 2);
    expect(d.y).toBeGreaterThanOrEqual(80);
  });

  it('gives the whole canvas for a call it cannot bound', () => {
    const { ctx } = fake(), r = new Recorder(ctx, 200, 100);
    draw(r.c, '12:00'); r.take();
    draw(r.c, '12:00'); r.c.drawImage(ctx.canvas, 0, 0);
    expect(r.take()).toEqual({ x: 0, y: 0, w: 200, h: 100 });
  });
});
