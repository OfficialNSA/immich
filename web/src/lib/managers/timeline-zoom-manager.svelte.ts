import { browser } from '$app/env';

const STORAGE_KEY = 'timeline-zoom';
const ZOOM_LEVELS = [0.4, 0.55, 0.75, 1, 1.35, 1.8, 2.5];
const DEFAULT_LEVEL = ZOOM_LEVELS.indexOf(1);

const readLevel = () => {
  if (!browser) {
    return DEFAULT_LEVEL;
  }

  const value = localStorage.getItem(STORAGE_KEY);
  if (value === null) {
    return DEFAULT_LEVEL;
  }

  const stored = Number(value);
  return Number.isInteger(stored) && stored >= 0 && stored < ZOOM_LEVELS.length ? stored : DEFAULT_LEVEL;
};

class TimelineZoomManager {
  #level = $state(readLevel());

  get scale() {
    return ZOOM_LEVELS[this.#level];
  }

  get canZoomIn() {
    return this.#level < ZOOM_LEVELS.length - 1;
  }

  get canZoomOut() {
    return this.#level > 0;
  }

  zoomIn() {
    this.#setLevel(this.#level + 1);
  }

  zoomOut() {
    this.#setLevel(this.#level - 1);
  }

  #setLevel(level: number) {
    const next = Math.min(Math.max(level, 0), ZOOM_LEVELS.length - 1);
    if (next === this.#level) {
      return;
    }

    this.#level = next;
    if (browser) {
      localStorage.setItem(STORAGE_KEY, String(next));
    }
  }
}

export const timelineZoomManager = new TimelineZoomManager();
