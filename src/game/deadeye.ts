export interface DeadEyeTarget {
  id: string;
  type: 'car_wheel' | 'npc_head' | 'npc_torso';
  x: number;
  y: number;
  z: number;
  marked: boolean;
}

export interface DeadEyeState {
  active: boolean;
  duration: number; // 3.0s max duration
  timer: number;
  cooldownTimer: number; // 20.0s cooldown
  cooldownMax: number;
  targets: DeadEyeTarget[];
}

export function createDeadEyeState(): DeadEyeState {
  return {
    active: false,
    duration: 3.0,
    timer: 0,
    cooldownTimer: 0,
    cooldownMax: 20.0,
    targets: [],
  };
}

export function canActivateDeadEye(state: DeadEyeState): boolean {
  return !state.active && state.cooldownTimer <= 0;
}

export function activateDeadEye(state: DeadEyeState): void {
  if (!canActivateDeadEye(state)) return;
  state.active = true;
  state.timer = state.duration;
  state.targets = [];
}

export function stepDeadEye(state: DeadEyeState, dt: number): void {
  if (state.cooldownTimer > 0) {
    state.cooldownTimer = Math.max(0, state.cooldownTimer - dt);
  }

  if (state.active) {
    // Effective time in dead eye ticks slower (slow-motion)
    const deadEyeDt = dt * 0.3;
    state.timer -= deadEyeDt;
    if (state.timer <= 0) {
      deactivateDeadEye(state);
    }
  }
}

export function deactivateDeadEye(state: DeadEyeState): void {
  if (!state.active) return;
  state.active = false;
  state.timer = 0;
  state.cooldownTimer = state.cooldownMax;
}
