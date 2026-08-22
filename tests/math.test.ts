import { describe, expect, it } from 'vitest';
import { distance, seededRandom } from '../src/utils/math';
import { LandmarkSmoother, MajorityVote } from '../src/utils/smoothing';

describe('math and smoothing utilities', () => {
  it('calculates normalized euclidean distance', () => {
    expect(distance([0, 0], [3, 4])).toBeCloseTo(Math.sqrt(12.5));
    expect(distance([], [])).toBe(Number.POSITIVE_INFINITY);
  });

  it('produces deterministic seeded random values', () => {
    const first = seededRandom('fixture');
    const second = seededRandom('fixture');
    expect([first(), first(), first()]).toEqual([second(), second(), second()]);
  });

  it('smooths landmarks without changing the array shape', () => {
    const smoother = new LandmarkSmoother();
    const first = smoother.update([{ x: 0, y: 0, z: 0, visibility: 1 }], 1);
    const second = smoother.update([{ x: 1, y: 1, z: 0, visibility: 1 }], 0.5);
    expect(first).toBe(second);
    expect(second[0].x).toBeCloseTo(0.5);
  });

  it('keeps a stable majority for noisy labels', () => {
    const vote = new MajorityVote<string>(5);
    vote.push('wave');
    vote.push('jump');
    vote.push('wave');
    expect(vote.push('wave')).toBe('wave');
  });
});
