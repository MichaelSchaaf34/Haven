import { describe, expect, it } from 'vitest';
import { clampZoom, distance, pinchZoom, wheelZoom } from './zoom';

const FONT = { min: 10, max: 20, step: 1 };
const SCALE = { min: 0.6, max: 2, step: 0.05 };

describe('clampZoom', () => {
  it('snaps to the step and clamps to the range', () => {
    expect(clampZoom(13.4, FONT)).toBe(13);
    expect(clampZoom(1.12, SCALE)).toBe(1.1);
    expect(clampZoom(99, FONT)).toBe(20);
    expect(clampZoom(0.1, SCALE)).toBe(0.6);
  });
});

describe('pinchZoom', () => {
  it('scales with finger spread', () => {
    expect(pinchZoom(1, 100, 200, SCALE)).toBe(2);
    expect(pinchZoom(1, 200, 150, SCALE)).toBe(0.75);
    expect(pinchZoom(12, 100, 150, FONT)).toBe(18);
  });
  it('clamps at the edges and tolerates a zero start distance', () => {
    expect(pinchZoom(1.5, 100, 400, SCALE)).toBe(2);
    expect(pinchZoom(1, 0, 50, SCALE)).toBe(1);
  });
});

describe('wheelZoom', () => {
  it('zooms in on negative delta and out on positive', () => {
    expect(wheelZoom(1, -50, SCALE)).toBeGreaterThan(1);
    expect(wheelZoom(1, 50, SCALE)).toBeLessThan(1);
  });
  it('lets many tiny trackpad deltas accumulate into a step', () => {
    let raw = 13;
    for (let i = 0; i < 10; i++) raw = wheelZoom(raw, -2, FONT);
    expect(clampZoom(raw, FONT)).toBe(16);
  });
  it('stays put at the limits', () => {
    expect(wheelZoom(20, -100, FONT)).toBe(20);
  });
});

describe('distance', () => {
  it('is euclidean', () => {
    expect(distance({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5);
  });
});
