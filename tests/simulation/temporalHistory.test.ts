import assert from 'node:assert/strict';
import test from 'node:test';

import { temporalHistoryConfidence } from '../../src/simulation/temporalHistory';

test('history confidence is maximal when neighbourhood clamping does not alter history', () => {
  assert.equal(temporalHistoryConfidence(0, 0), 1);
  assert.equal(temporalHistoryConfidence(0.004, 0.02), 1);
});

test('history confidence decreases smoothly as clamp correction grows', () => {
  const low = temporalHistoryConfidence(0.08 * 0.2, 0.2);
  const middle = temporalHistoryConfidence(0.25 * 0.2, 0.2);
  const high = temporalHistoryConfidence(0.42 * 0.2, 0.2);

  assert.ok(low > middle);
  assert.ok(Math.abs(middle - 0.5) < 1e-12);
  assert.equal(high, 0);
});

test('larger local neighbourhood range makes the same clamp correction less suspicious', () => {
  const narrow = temporalHistoryConfidence(0.08, 0.1);
  const broad = temporalHistoryConfidence(0.08, 0.4);
  assert.ok(broad > narrow);
});

test('history confidence remains bounded and rejects non-finite inputs', () => {
  for (const error of [-1, 0, 0.01, 0.1, 1, 100]) {
    const confidence = temporalHistoryConfidence(error, 0.3);
    assert.ok(confidence >= 0 && confidence <= 1);
  }
  assert.equal(temporalHistoryConfidence(Number.NaN, 0.2), 0);
  assert.equal(temporalHistoryConfidence(0.2, Number.POSITIVE_INFINITY), 0);
});
