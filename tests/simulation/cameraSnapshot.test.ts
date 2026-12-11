import assert from 'node:assert/strict';
import test from 'node:test';
import {
  deriveFreeControllerState,
  deriveOrbitControllerState,
} from '../../src/engine/cameraSnapshot';

test('orbit snapshot reconstruction preserves the camera position and target', () => {
  const position: [number, number, number] = [8.2, 3.1, 6.4];
  const target: [number, number, number] = [1.2, 2.0, -3.5];
  const state = deriveOrbitControllerState(position, target);
  const cosPitch = Math.cos(state.pitch);
  const reconstructed: [number, number, number] = [
    state.center[0] + Math.sin(state.yaw) * cosPitch * state.radius,
    state.center[1] - Math.sin(state.pitch) * state.radius,
    state.center[2] + Math.cos(state.yaw) * cosPitch * state.radius,
  ];

  reconstructed.forEach((value, index) => {
    assert.ok(Math.abs(value - position[index]) < 1e-10);
  });
  assert.deepEqual(state.center, target);
});

test('free-camera snapshot reconstruction preserves its viewing direction', () => {
  const position: [number, number, number] = [-2.5, 4.1, 8.0];
  const target: [number, number, number] = [3.0, 6.2, -1.0];
  const state = deriveFreeControllerState(position, target);
  assert.ok(state);

  const forward: [number, number, number] = [
    Math.sin(state.yaw) * Math.cos(state.pitch),
    Math.sin(state.pitch),
    -Math.cos(state.yaw) * Math.cos(state.pitch),
  ];
  const dx = target[0] - position[0];
  const dy = target[1] - position[1];
  const dz = target[2] - position[2];
  const length = Math.hypot(dx, dy, dz);
  const expected = [dx / length, dy / length, dz / length];

  forward.forEach((value, index) => {
    assert.ok(Math.abs(value - expected[index]) < 1e-10);
  });
});

test('free-camera reconstruction preserves vertical views and current yaw', () => {
  const state = deriveFreeControllerState([1, 2, 3], [1, 8, 3], 0.75);
  assert.deepEqual(state, { yaw: 0.75, pitch: Math.PI / 2 });
});

test('free-camera reconstruction rejects a zero-length viewing direction', () => {
  assert.equal(deriveFreeControllerState([1, 2, 3], [1, 2, 3]), null);
});
