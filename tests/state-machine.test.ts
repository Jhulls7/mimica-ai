import { describe, expect, it } from 'vitest';
import { AppStateMachine } from '../src/core/stateMachine';

describe('application state machine', () => {
  it('allows the camera lifecycle', () => {
    const machine = new AppStateMachine();
    machine.transition('cameraPermission');
    machine.transition('calibration');
    machine.transition('active');
    machine.transition('degradedTracking');
    machine.transition('active');
    machine.transition('paused');
    machine.transition('results');
    expect(machine.state).toBe('results');
  });

  it('rejects contradictory transitions', () => {
    const machine = new AppStateMachine('ready');
    expect(machine.canTransition('results')).toBe(true);
    expect(machine.canTransition('loading')).toBe(false);
    expect(() => machine.transition('loading')).toThrow('Transición no permitida');
  });
});
