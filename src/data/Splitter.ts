import type { RecordedExample, SplitDataset } from '../core/types';
import { seededRandom } from '../utils/math';

function shuffle<T>(values: T[], random: () => number): T[] {
  for (let index = values.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [values[index], values[swapIndex]] = [values[swapIndex], values[index]];
  }
  return values;
}

export function splitDataset(
  examples: readonly RecordedExample[],
  seed = 'mimica-ai-v1',
): SplitDataset {
  const grouped = new Map<string, RecordedExample[]>();
  for (const example of examples) {
    const group = grouped.get(example.label) ?? [];
    group.push(example);
    grouped.set(example.label, group);
  }

  const split: SplitDataset = { train: [], validation: [], test: [] };
  for (const [label, group] of grouped) {
    const random = seededRandom(`${seed}:${label}`);
    const shuffled = shuffle([...group], random);
    const trainCount = Math.max(1, Math.floor(shuffled.length * 0.7));
    const validationCount = shuffled.length >= 3 ? Math.max(1, Math.floor(shuffled.length * 0.15)) : shuffled.length === 2 ? 1 : 0;
    const safeValidationCount = Math.min(validationCount, Math.max(0, shuffled.length - trainCount));
    split.train.push(...shuffled.slice(0, trainCount));
    split.validation.push(...shuffled.slice(trainCount, trainCount + safeValidationCount));
    split.test.push(...shuffled.slice(trainCount + safeValidationCount));
  }

  return split;
}
