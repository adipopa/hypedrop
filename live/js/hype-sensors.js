import { audioRmsScore, combineSensors, movementScore, verticalPhoneScore } from './hype-score.mjs';

function requestSensorPermission(Sensor) {
  if (typeof Sensor === 'undefined' || typeof Sensor.requestPermission !== 'function') return Promise.resolve('granted');
  return Sensor.requestPermission();
}

function rmsOf(analyser, buffer) {
  analyser.getByteTimeDomainData(buffer);
  let total = 0;
  for (const byte of buffer) {
    const sample = (byte - 128) / 128;
    total += sample * sample;
  }
  return Math.sqrt(total / buffer.length);
}

export class MobileHypeSensors {
  constructor(onScore) {
    this.onScore = onScore;
    this.motionSamples = [];
    this.orientation = 0;
    this.audioScore = 0;
    this.latestMovement = 0;
    this.stream = null;
    this.context = null;
    this.timer = null;
    this.gravityBaseline = null;
    this.onMotion = event => {
      const acceleration = event.acceleration;
      const gravity = event.accelerationIncludingGravity;
      const values = acceleration && [acceleration.x, acceleration.y, acceleration.z].every(Number.isFinite)
        ? [acceleration.x, acceleration.y, acceleration.z]
        : gravity && [gravity.x, gravity.y, gravity.z].every(Number.isFinite)
          ? [gravity.x, gravity.y, gravity.z]
          : null;
      if (!values) return;
      if (acceleration && [acceleration.x, acceleration.y, acceleration.z].every(Number.isFinite)) {
        this.latestMovement = Math.hypot(...values);
      } else if (!this.gravityBaseline) {
        this.gravityBaseline = values.slice();
        this.latestMovement = 0;
      } else {
        const delta = values.map((value, i) => value - this.gravityBaseline[i]);
        this.latestMovement = Math.hypot(...delta);
        this.gravityBaseline = this.gravityBaseline.map((value, i) => value * 0.92 + values[i] * 0.08);
      }
    };
    this.onOrientation = event => {
      this.orientation = verticalPhoneScore(event.beta);
    };
  }

  async start() {
    if (!window.isSecureContext || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Secure HTTPS and microphone access are required for Live Sync.');
    }
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) throw new Error('Web Audio is not available in this browser.');
    if (typeof DeviceMotionEvent === 'undefined' || typeof DeviceOrientationEvent === 'undefined') {
      throw new Error('This browser does not provide motion and orientation sensors.');
    }

    const motionPermission = requestSensorPermission(DeviceMotionEvent);
    const orientationPermission = requestSensorPermission(DeviceOrientationEvent);
    const [motion, orientation] = await Promise.all([motionPermission, orientationPermission]);
    if (motion !== 'granted' || orientation !== 'granted') throw new Error('Motion sensor permission was not granted.');

    this.stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    try {
      this.context = new AudioContextClass();
      await this.context.resume();
      const source = this.context.createMediaStreamSource(this.stream);
      const analyser = this.context.createAnalyser();
      analyser.fftSize = 1024;
      source.connect(analyser);
      const buffer = new Uint8Array(analyser.fftSize);
      window.addEventListener('devicemotion', this.onMotion);
      window.addEventListener('deviceorientation', this.onOrientation);
      this.timer = window.setInterval(() => {
        this.audioScore = audioRmsScore(rmsOf(analyser, buffer));
        this.motionSamples.push(this.latestMovement);
        if (this.motionSamples.length > 8) this.motionSamples.shift();
        this.onScore(combineSensors(
          movementScore(this.motionSamples),
          this.orientation,
          this.audioScore
        ));
      }, 500);
    } catch (error) {
      await this.stop();
      throw error;
    }
  }

  async stop() {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    window.removeEventListener('devicemotion', this.onMotion);
    window.removeEventListener('deviceorientation', this.onOrientation);
    if (this.stream) this.stream.getTracks().forEach(track => track.stop());
    this.stream = null;
    if (this.context && this.context.state !== 'closed') await this.context.close();
    this.context = null;
    this.motionSamples = [];
  }
}

export class AudioHypeMonitor {
  constructor(onScore) {
    this.onScore = onScore;
    this.stream = null;
    this.context = null;
    this.timer = null;
  }

  async start() {
    if (!window.isSecureContext || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Secure HTTPS and microphone access are required for FOH audio mode.');
    }
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) throw new Error('Web Audio is not available in this browser.');
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      this.context = new AudioContextClass();
      await this.context.resume();
      const source = this.context.createMediaStreamSource(this.stream);
      const analyser = this.context.createAnalyser();
      analyser.fftSize = 1024;
      source.connect(analyser);
      const buffer = new Uint8Array(analyser.fftSize);
      this.timer = window.setInterval(() => this.onScore(audioRmsScore(rmsOf(analyser, buffer))), 500);
    } catch (error) {
      await this.stop();
      throw error;
    }
  }

  async stop() {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    if (this.stream) this.stream.getTracks().forEach(track => track.stop());
    this.stream = null;
    if (this.context && this.context.state !== 'closed') await this.context.close();
    this.context = null;
  }
}
