import { STORAGE_KEYS } from '../core/config';
import { clamp } from '../utils/math';
import type { FeatureFrame, RecordedExample } from '../core/types';

function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function isFeatureFrame(value: unknown): value is FeatureFrame {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<FeatureFrame>;
  return (
    typeof candidate.timestamp === 'number' &&
    Array.isArray(candidate.values) &&
    candidate.values.every((entry) => typeof entry === 'number') &&
    typeof candidate.confidence === 'number' &&
    typeof candidate.valid === 'boolean'
  );
}

function isRecordedExample(value: unknown): value is RecordedExample {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<RecordedExample>;
  return (
    typeof candidate.id === 'string' &&
    typeof candidate.label === 'string' &&
    typeof candidate.createdAt === 'string' &&
    typeof candidate.durationMs === 'number' &&
    (candidate.source === 'camera' || candidate.source === 'replay') &&
    Array.isArray(candidate.frames) &&
    candidate.frames.every(isFeatureFrame) &&
    typeof candidate.quality === 'number'
  );
}

function cloneExample(example: RecordedExample): RecordedExample {
  return {
    ...example,
    frames: example.frames.map((frame) => ({
      ...frame,
      values: [...frame.values],
    })),
  };
}

export class DatasetStore {
  private examples: RecordedExample[];

  public constructor() {
    this.examples = this.load();
  }

  public getAll(): RecordedExample[] {
    return this.examples.map(cloneExample);
  }

  public replace(examples: readonly RecordedExample[]): void {
    this.examples = examples.map(cloneExample);
    this.persist();
  }

  public add(example: RecordedExample): RecordedExample {
    const normalized: RecordedExample = {
      ...cloneExample(example),
      id: example.id || makeId('example'),
      label: example.label.trim().slice(0, 40),
      quality: clamp(example.quality, 0, 1),
    };
    if (!normalized.label || normalized.frames.length === 0) {
      throw new Error('Una captura necesita una etiqueta y al menos un frame.');
    }
    this.examples.push(normalized);
    this.persist();
    return cloneExample(normalized);
  }

  public remove(id: string): boolean {
    const before = this.examples.length;
    this.examples = this.examples.filter((example) => example.id !== id);
    if (this.examples.length !== before) this.persist();
    return this.examples.length !== before;
  }

  public duplicate(id: string): RecordedExample | null {
    const source = this.examples.find((example) => example.id === id);
    if (!source) return null;
    const duplicateCount = this.examples.filter((example) => example.derivedFrom === id).length;
    if (duplicateCount >= 2) return null;
    const duplicate = cloneExample(source);
    duplicate.id = makeId('duplicate');
    duplicate.createdAt = new Date().toISOString();
    duplicate.derivedFrom = id;
    this.examples.push(duplicate);
    this.persist();
    return cloneExample(duplicate);
  }

  public import(value: unknown): number {
    const candidate = value as { examples?: unknown };
    const rawExamples = Array.isArray(candidate?.examples) ? candidate.examples : value;
    if (!Array.isArray(rawExamples)) throw new Error('El archivo no contiene una lista de ejemplos.');
    const valid = rawExamples.filter(isRecordedExample).map(cloneExample);
    if (valid.length === 0) throw new Error('No se encontraron ejemplos compatibles.');
    const existingIds = new Set(this.examples.map((example) => example.id));
    for (const example of valid) {
      if (existingIds.has(example.id)) example.id = makeId('imported');
      this.examples.push(example);
    }
    this.persist();
    return valid.length;
  }

  public clear(): void {
    this.examples = [];
    this.persist();
  }

  private load(): RecordedExample[] {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.dataset);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as unknown;
      const candidate = parsed as { examples?: unknown };
      const examples = Array.isArray(candidate?.examples) ? candidate.examples : parsed;
      return Array.isArray(examples) ? examples.filter(isRecordedExample).map(cloneExample) : [];
    } catch {
      return [];
    }
  }

  private persist(): void {
    try {
      localStorage.setItem(STORAGE_KEYS.dataset, JSON.stringify({ version: 1, examples: this.examples }));
    } catch {
      // The in-memory dataset continues to work when storage is unavailable.
    }
  }
}
