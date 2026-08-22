import type { AppState } from './types';

const TRANSITIONS: Record<AppState, readonly AppState[]> = {
  loading: ['cameraPermission', 'ready', 'error'],
  cameraPermission: ['calibration', 'ready', 'error'],
  calibration: ['ready', 'active', 'degradedTracking', 'error'],
  ready: ['active', 'cameraPermission', 'calibration', 'results', 'error'],
  active: ['paused', 'degradedTracking', 'results', 'ready', 'error'],
  paused: ['active', 'ready', 'results', 'error'],
  degradedTracking: ['active', 'paused', 'ready', 'error'],
  results: ['ready', 'active', 'error'],
  error: ['loading', 'cameraPermission', 'ready'],
};

export class AppStateMachine {
  private currentState: AppState;
  private readonly listeners = new Set<(state: AppState) => void>();

  public constructor(initialState: AppState = 'loading') {
    this.currentState = initialState;
  }

  public get state(): AppState {
    return this.currentState;
  }

  public canTransition(nextState: AppState): boolean {
    return nextState === this.currentState || TRANSITIONS[this.currentState].includes(nextState);
  }

  public transition(nextState: AppState): AppState {
    if (!this.canTransition(nextState)) {
      throw new Error(`Transición no permitida: ${this.currentState} → ${nextState}`);
    }
    this.currentState = nextState;
    this.listeners.forEach((listener) => listener(nextState));
    return nextState;
  }

  public subscribe(listener: (state: AppState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
