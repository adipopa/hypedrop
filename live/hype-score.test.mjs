import test from 'node:test';
import assert from 'node:assert/strict';
import {
  audioRmsScore,
  combineSensors,
  movementScore,
  simulationScore,
  verticalPhoneScore
} from './js/hype-score.mjs';

test('combines normalized inputs with the specified sensor weights', () => {
  assert.equal(combineSensors(1, 0.5, 0), 0.6);
  assert.equal(combineSensors(4, -1, 0), 0.5);
});

test('motion score distinguishes rhythmic motion from a still phone', () => {
  assert.equal(movementScore([0, 0, 0, 0, 0, 0]), 0);
  assert.ok(movementScore([0, 3, 0, 3, 0, 3, 0, 3]) > 0.3);
});

test('orientation and local microphone levels stay within 0..1', () => {
  assert.equal(verticalPhoneScore(0), 1);
  assert.ok(verticalPhoneScore(90) < 0.01);
  assert.equal(audioRmsScore(0), 0);
  assert.equal(audioRmsScore(1), 1);
});

test('simulation builds to a peak then drops and repeats', () => {
  const cycle = 36000;
  assert.equal(simulationScore(0), 0.12);
  assert.ok(simulationScore(cycle * 0.72) > 0.9);
  assert.ok(simulationScore(cycle * 0.9) < simulationScore(cycle * 0.72));
  assert.equal(simulationScore(cycle), simulationScore(0));
});
