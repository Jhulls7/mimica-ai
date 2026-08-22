import { DEFAULT_CONFIG, STORAGE_KEYS } from './config';
import type { AppConfig, RecordedExample, SerializedModel } from './types';

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage may be disabled in private browsing; runtime remains usable.
  }
}

export function loadConfig(): AppConfig {
  const stored = readJson<Partial<AppConfig>>(STORAGE_KEYS.config);
  return { ...DEFAULT_CONFIG, ...stored };
}

export function saveConfig(config: AppConfig): void {
  writeJson(STORAGE_KEYS.config, config);
}

export function loadModel(): SerializedModel | null {
  return readJson<SerializedModel>(STORAGE_KEYS.model);
}

export function saveModel(model: SerializedModel): void {
  writeJson(STORAGE_KEYS.model, model);
}

export function clearModel(): void {
  try {
    localStorage.removeItem(STORAGE_KEYS.model);
  } catch {
    // No-op when storage is unavailable.
  }
}

export function downloadJson(filename: string, value: unknown): void {
  const blob = new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function readJsonFile(file: File): Promise<unknown> {
  return JSON.parse(await file.text()) as unknown;
}

export function serializeDataset(examples: RecordedExample[]): object {
  return {
    schema: 'mimica-ai.dataset',
    version: 1,
    exportedAt: new Date().toISOString(),
    examples,
  };
}
