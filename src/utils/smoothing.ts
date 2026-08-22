import { clamp, lerp } from './math';
import type { Landmark } from '../core/types';

export class LandmarkSmoother {
  private smoothed: Landmark[] = [];

  public update(raw: readonly Landmark[], amount: number): Landmark[] {
    const alpha = clamp(amount, 0.04, 1);
    if (this.smoothed.length !== raw.length) {
      this.smoothed = raw.map((landmark) => ({ ...landmark }));
      return this.smoothed;
    }

    for (let index = 0; index < raw.length; index += 1) {
      const source = raw[index];
      const target = this.smoothed[index];
      target.x = lerp(target.x, source.x, alpha);
      target.y = lerp(target.y, source.y, alpha);
      target.z = lerp(target.z, source.z, alpha);
      target.visibility = lerp(target.visibility, source.visibility, alpha);
      if (source.presence !== undefined) {
        target.presence = lerp(target.presence ?? source.presence, source.presence, alpha);
      }
    }
    return this.smoothed;
  }

  public reset(): void {
    this.smoothed = [];
  }
}

export class MajorityVote<T> {
  private readonly values: T[] = [];

  public constructor(private readonly limit: number) {}

  public push(value: T): T {
    this.values.push(value);
    if (this.values.length > this.limit) this.values.shift();
    const counts = new Map<T, number>();
    let winner = value;
    let winnerCount = 0;
    for (const entry of this.values) {
      const count = (counts.get(entry) ?? 0) + 1;
      counts.set(entry, count);
      if (count > winnerCount) {
        winner = entry;
        winnerCount = count;
      }
    }
    return winner;
  }

  public clear(): void {
    this.values.length = 0;
  }
}
