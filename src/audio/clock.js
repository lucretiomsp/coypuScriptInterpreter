// Web Audio lookahead scheduler ("A Tale of Two Clocks"): a coarse JS timer wakes up every
// `interval` ms and schedules, at exact audio-clock times, every step that starts within the
// next `lookahead` seconds.
//
// The clock knows nothing about sequencers. It asks `stepDuration()` before each step, so a
// tempo change applies from the next step without a jump, and hands each step's start time and
// duration to `onStep(time, duration)`.

export class Clock {
  /**
   * @param {object} options
   * @param {() => number} options.now               current audio time in seconds
   * @param {() => number} options.stepDuration      seconds per step, read before every step
   * @param {(time: number, duration: number) => void} options.onStep  schedule one step
   * @param {number} [options.lookahead=0.1]         seconds scheduled ahead of `now`
   * @param {number} [options.interval=25]           timer period in ms
   * @param {number} [options.startDelay=0.05]       seconds between start() and the first step
   * @param {Function} [options.setInterval]         injectable for tests
   * @param {Function} [options.clearInterval]
   */
  constructor({
    now, stepDuration, onStep,
    lookahead = 0.1, interval = 25, startDelay = 0.05,
    setInterval: setIntervalFn = globalThis.setInterval?.bind(globalThis),
    clearInterval: clearIntervalFn = globalThis.clearInterval?.bind(globalThis),
  }) {
    Object.assign(this, { now, stepDuration, onStep, lookahead, interval, startDelay });
    this.setIntervalFn = setIntervalFn;
    this.clearIntervalFn = clearIntervalFn;
    this.timer = null;
    this.nextTime = 0;
    this.running = false;
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.nextTime = this.now() + this.startDelay;
    this.tick();
    if (this.setIntervalFn) this.timer = this.setIntervalFn(() => this.tick(), this.interval);
  }

  stop() {
    this.running = false;
    if (this.timer !== null) this.clearIntervalFn?.(this.timer);
    this.timer = null;
  }

  /** Schedule every step that starts before now + lookahead. */
  tick() {
    const horizon = this.now() + this.lookahead;
    // after a long stall (a background tab), skip ahead instead of firing a burst of late steps
    if (this.nextTime < this.now() - this.lookahead) this.nextTime = this.now();
    while (this.running && this.nextTime < horizon) {
      const time = this.nextTime;
      const duration = this.stepDuration();
      this.onStep(time, duration);
      this.nextTime = time + duration;
    }
  }
}
