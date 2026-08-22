import { clamp, mean } from '../utils/math';
import type { FeatureFrame, RecordedExample, SourceMode } from '../core/types';

export type RecorderState = 'idle' | 'countdown' | 'recording' | 'paused' | 'reviewing';

export interface RecorderSnapshot {
  state: RecorderState;
  label: string;
  remainingCountdownMs: number;
  elapsedMs: number;
  frameCount: number;
}

interface RecordingSession {
  label: string;
  source: SourceMode;
  countdownEndsAt: number;
  startedAt: number;
  frames: FeatureFrame[];
}

function makeId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return `capture-${crypto.randomUUID()}`;
  return `capture-${Date.now()}`;
}

export class Recorder {
  private recorderState: RecorderState = 'idle';
  private session: RecordingSession | null = null;
  private pendingExample: RecordedExample | null = null;
  private readonly listeners = new Set<(snapshot: RecorderSnapshot) => void>();

  public get state(): RecorderState {
    return this.recorderState;
  }

  public get snapshot(): RecorderSnapshot {
    const session = this.session;
    const now = performance.now();
    return {
      state: this.recorderState,
      label: session?.label ?? this.pendingExample?.label ?? '',
      remainingCountdownMs: session ? Math.max(0, session.countdownEndsAt - now) : 0,
      elapsedMs: session ? Math.max(0, now - session.startedAt) : this.pendingExample?.durationMs ?? 0,
      frameCount: session?.frames.length ?? this.pendingExample?.frames.length ?? 0,
    };
  }

  public subscribe(listener: (snapshot: RecorderSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  public start(label: string, now = performance.now(), countdownMs = 3000, source: SourceMode = 'camera'): void {
    const normalizedLabel = label.trim().slice(0, 40);
    if (!normalizedLabel) throw new Error('Escribe una etiqueta antes de grabar.');
    if (this.recorderState !== 'idle') throw new Error('La grabadora ya está ocupada.');
    this.session = {
      label: normalizedLabel,
      source,
      countdownEndsAt: now + countdownMs,
      startedAt: now + countdownMs,
      frames: [],
    };
    this.recorderState = 'countdown';
    this.emit();
  }

  public tick(now = performance.now()): void {
    const session = this.session;
    if (!session) return;
    if (this.recorderState === 'countdown' && now >= session.countdownEndsAt) {
      session.startedAt = now;
      this.recorderState = 'recording';
      this.emit();
    }
    if (this.recorderState === 'recording' && now - session.startedAt > 10000) {
      this.finish(now);
    }
    this.emit();
  }

  public pushFrame(frame: FeatureFrame): void {
    if (this.recorderState !== 'recording' || !this.session || !frame.valid) return;
    const previous = this.session.frames[this.session.frames.length - 1];
    if (previous && frame.timestamp - previous.timestamp < 20) return;
    this.session.frames.push({ ...frame, values: [...frame.values] });
    this.emit();
  }

  public pause(): void {
    if (this.recorderState === 'recording') {
      this.recorderState = 'paused';
      this.emit();
    }
  }

  public resume(): void {
    if (this.recorderState === 'paused') {
      this.recorderState = 'recording';
      this.emit();
    }
  }

  public finish(now = performance.now()): RecordedExample | null {
    if (!this.session || !['recording', 'paused'].includes(this.recorderState)) return null;
    const session = this.session;
    if (session.frames.length < 8) {
      this.cancel();
      return null;
    }
    const durationMs = Math.max(1, now - session.startedAt);
    this.pendingExample = {
      id: makeId(),
      label: session.label,
      createdAt: new Date().toISOString(),
      durationMs,
      source: session.source,
      frames: session.frames.map((frame) => ({ ...frame, values: [...frame.values] })),
      quality: clamp(mean(session.frames.map((frame) => frame.confidence)), 0, 1),
    };
    this.session = null;
    this.recorderState = 'reviewing';
    this.emit();
    return this.pendingExample;
  }

  public commitReview(): RecordedExample | null {
    if (this.recorderState !== 'reviewing' || !this.pendingExample) return null;
    const example = this.pendingExample;
    this.pendingExample = null;
    this.recorderState = 'idle';
    this.emit();
    return example;
  }

  public discardReview(): void {
    if (this.recorderState === 'reviewing') {
      this.pendingExample = null;
      this.recorderState = 'idle';
      this.emit();
    }
  }

  public cancel(): void {
    this.session = null;
    this.pendingExample = null;
    this.recorderState = 'idle';
    this.emit();
  }

  private emit(): void {
    const snapshot = this.snapshot;
    this.listeners.forEach((listener) => listener(snapshot));
  }
}
