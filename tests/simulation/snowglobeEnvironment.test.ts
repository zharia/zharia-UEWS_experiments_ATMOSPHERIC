import assert from 'node:assert/strict';
import test from 'node:test';

import {
  getSnowglobeEnvironmentState,
  SNOWGLOBE_ENVIRONMENT_DWELL_SECONDS,
  SNOWGLOBE_ENVIRONMENT_PROFILES,
  SNOWGLOBE_ENVIRONMENT_TRANSITION_SECONDS,
} from '../../src/simulation/snowglobeEnvironment';

test('the cycle exposes four distinct deterministic environment profiles', () => {
  assert.equal(SNOWGLOBE_ENVIRONMENT_PROFILES.length, 4);
  const profiles = Array.from({ length: 4 }, (_, index) =>
    getSnowglobeEnvironmentState(index * SNOWGLOBE_ENVIRONMENT_DWELL_SECONDS, 0).from
  );
  assert.deepEqual(profiles, [0, 1, 2, 3]);
});

test('scene seed deterministically offsets the initial environment', () => {
  assert.equal(getSnowglobeEnvironmentState(0, 0).from, 0);
  assert.equal(getSnowglobeEnvironmentState(0, 2).from, 2);
  assert.deepEqual(
    getSnowglobeEnvironmentState(91.25, 17),
    getSnowglobeEnvironmentState(91.25, 17)
  );
});

test('environment remains stable until the final 36 seconds of its dwell', () => {
  const before = getSnowglobeEnvironmentState(200, 0);
  assert.equal(before.from, 0);
  assert.equal(before.to, 1);
  assert.equal(before.blend, 0);
});

test('transition uses smoothstep and reaches its target at the cycle boundary', () => {
  const start = SNOWGLOBE_ENVIRONMENT_DWELL_SECONDS - SNOWGLOBE_ENVIRONMENT_TRANSITION_SECONDS;
  const atStart = getSnowglobeEnvironmentState(start, 0);
  const midpoint = getSnowglobeEnvironmentState(start + 18, 0);
  const atEnd = getSnowglobeEnvironmentState(SNOWGLOBE_ENVIRONMENT_DWELL_SECONDS, 0);
  assert.equal(atStart.blend, 0);
  assert.ok(Math.abs(midpoint.blend - 0.5) < 1e-12);
  assert.equal(atEnd.from, 1);
  assert.equal(atEnd.blend, 0);
});

test('transition is continuous across a cycle boundary', () => {
  const beforeBoundary = getSnowglobeEnvironmentState(239.999, 0);
  const afterBoundary = getSnowglobeEnvironmentState(240, 0);
  assert.equal(beforeBoundary.to, afterBoundary.from);
  assert.ok(beforeBoundary.blend > 0.999999);
  assert.equal(afterBoundary.blend, 0);
});

test('non-finite time and seed resolve to a stable baseline', () => {
  assert.deepEqual(
    getSnowglobeEnvironmentState(Number.NaN, Number.NaN),
    getSnowglobeEnvironmentState(0, 0)
  );
});
