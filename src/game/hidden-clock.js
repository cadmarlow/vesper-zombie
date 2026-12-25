const INTERVAL = 33;

/**
 * Goes on beating while the page is behind another one, where animation frames
 * stop and timers come once a second. Those of a worker keep their pace.
 */
export class HiddenClock {
  constructor(beat) {
    this.beat = beat;
  }
  run(on) {
    if (on === !!this.worker) return;
    if (!on) {
      this.worker.terminate();
      this.worker = null;
      return;
    }
    if (!globalThis.Worker) return;
    this.worker = new Worker(
      new URL("./hidden-clock-worker.js", import.meta.url),
    );
    this.worker.onmessage = () => this.beat();
    this.worker.postMessage(INTERVAL);
  }
}
