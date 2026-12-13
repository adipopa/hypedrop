export const clamp01 = value => Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));

export function combineSensors(movement, orientation, audio) {
  return clamp01(clamp01(movement) * 0.5 + clamp01(orientation) * 0.2 + clamp01(audio) * 0.3);
}

export function movementScore(samples) {
  if (!samples.length) return 0;
  const mean = samples.reduce((sum, value) => sum + value, 0) / samples.length;
  const variance = samples.reduce((sum, value) => sum + (value - mean) ** 2, 0) / samples.length;
  const intensity = clamp01(Math.sqrt(variance) / 3.5);
  if (samples.length < 6) return intensity;

  const centered = samples.map(value => value - mean);
  let rhythm = 0;
  for (let lag = 1; lag <= Math.min(5, Math.floor(samples.length / 2)); lag++) {
    let numerator = 0, left = 0, right = 0;
    for (let i = lag; i < centered.length; i++) {
      numerator += centered[i] * centered[i - lag];
      left += centered[i] ** 2;
      right += centered[i - lag] ** 2;
    }
    const correlation = left && right ? numerator / Math.sqrt(left * right) : 0;
    rhythm = Math.max(rhythm, correlation);
  }
  return clamp01(intensity * (0.7 + 0.3 * clamp01((rhythm - 0.1) / 0.8)));
}

export function verticalPhoneScore(beta) {
  if (!Number.isFinite(beta)) return 0;
  return clamp01(Math.abs(Math.cos(beta * Math.PI / 180)));
}

export function audioRmsScore(rms) {
  return clamp01((rms - 0.008) / 0.12);
}

export function simulationScore(timestamp, cycleMs = 36000) {
  const phase = ((timestamp % cycleMs) + cycleMs) % cycleMs / cycleMs;
  if (phase < 0.72) {
    const rise = phase / 0.72;
    const eased = rise * rise * (3 - 2 * rise);
    return clamp01(0.12 + 0.84 * eased);
  }
  const drop = (phase - 0.72) / 0.28;
  const eased = drop * drop * (3 - 2 * drop);
  return clamp01(0.96 - 0.84 * eased);
}
