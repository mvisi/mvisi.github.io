// What Fallen star remembers between visits.

export interface Progress {
  /** The star has been brought home at least once. */
  done: boolean;
  /** Fastest time in seconds, or 0. */
  best: number;
  /** The mission to continue from, with the state it was reached in. */
  mission: number;
  time: number;
  lit: string[];
  helmet: boolean;
}

const KEY = "fallen-star";
const EMPTY: Progress = {
  done: false,
  best: 0,
  mission: 0,
  time: 0,
  lit: [],
  helmet: false,
};

// Storage can be blocked, or hold something unreadable. The game then simply
// starts from the beginning.
export function loadProgress(): Progress {
  try {
    const saved = JSON.parse(
      localStorage.getItem(KEY) ?? "{}"
    ) as Partial<Progress>;
    const progress = { ...EMPTY, ...saved };
    const valid = Number.isInteger(progress.mission) && progress.mission >= 0;
    return valid && progress.mission <= 6 ? progress : { ...EMPTY };
  } catch {
    return { ...EMPTY };
  }
}

export function saveProgress(progress: Progress) {
  try {
    localStorage.setItem(KEY, JSON.stringify(progress));
  } catch {
    // Playing on without saving is fine.
  }
}
