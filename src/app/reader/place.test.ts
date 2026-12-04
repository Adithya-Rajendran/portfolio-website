// Unit tests of the place of the reader's frame on the screen.
import { describe, expect, it } from 'vitest';
import { clipOf, offScreen } from './place.ts';

const frame = (transform: string) => ({ width: 800, height: 500, transform, reveal: 1 });

describe('offScreen', () => {
  it('keeps a frame at rest on the screen', () => {
    expect(offScreen(frame('translate(10px, 20px)'), 1920, 1080)).toBe(false);
    expect(offScreen(frame('matrix3d(1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1)'), 1920, 1080)).toBe(false);
  });

  it('hides a frame with a corner behind the eye', () => {
    expect(offScreen(frame('matrix3d(1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,-1)'), 1920, 1080)).toBe(true);
    expect(offScreen(frame('matrix3d(1,0,0,-0.01,0,1,0,0,0,0,1,0,0,0,0,1)'), 1920, 1080)).toBe(true);
  });

  it('hides a frame that covers more than four windows', () => {
    expect(offScreen(frame('matrix3d(20,0,0,0,0,20,0,0,0,0,1,0,0,0,0,1)'), 1920, 1080)).toBe(true);
  });
});

describe('clipOf', () => {
  it('cuts the part of the frame that is not open', () => {
    expect(clipOf(0.25)).toBe('inset(0 0 75.00% 0)');
    expect(clipOf(1)).toBe('');
  });
});
