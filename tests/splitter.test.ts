import { describe, expect, it } from 'vitest';
import { createDemoExamples } from '../src/data/fixtures';
import { splitDataset } from '../src/data/Splitter';

describe('dataset split', () => {
  it('is deterministic and keeps examples disjoint', () => {
    const examples = createDemoExamples(undefined, 4);
    const first = splitDataset(examples, 'test-seed');
    const second = splitDataset(examples, 'test-seed');
    expect(first).toEqual(second);
    const ids = [...first.train, ...first.validation, ...first.test].map((example) => example.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('keeps every action represented in training when enough examples exist', () => {
    const split = splitDataset(createDemoExamples(undefined, 4));
    const labels = new Set(split.train.map((example) => example.label));
    expect(labels.size).toBe(5);
  });
});
