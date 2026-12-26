// Load profiles. `steps`: viewers to reach, over how many seconds, and how long to stay there.
// Judges and reviewers work through the whole run; `gameSeconds` is one team's turn at a table.

/** Pass/fail limits. Latencies are 95th percentiles in ms. */
export const LIMITS = {
  errorRate: 0.01,
  p95: {
    'public event': 1500,
    'public ranking': 1500,
    'autosave draft': 1000,
    'submit score': 1500,
    'approve score': 1500,
    login: 2000,
    // From the first notice of a change to the new data on a viewer's screen.
    'change on screen': 5000,
  },
}

/** Stops the run at once: the server is in trouble, not just slow. Checked over 15 s. */
export const ABORT = { errorRate: 0.1, p95: 10_000, minRequests: 30 }

const step = (viewers, ramp, hold) => ({ viewers, ramp, hold })

export const PROFILES = {
  /** Does everything work? Barely any load. */
  smoke: { steps: [step(3, 5, 55)], tvs: 1, judges: 2, reviewers: 1, gameSeconds: 20 },
  /** A regional event: most of the audience is in the hall. */
  regional: { steps: [step(60, 60, 540)], tvs: 3, judges: 12, reviewers: 2, gameSeconds: 150 },
  /** A national final with parents and schools following along. */
  final: { steps: [step(300, 180, 720)], tvs: 6, judges: 12, reviewers: 3, gameSeconds: 150 },
  /** The link is announced on stage: everybody opens it within 30 s. */
  spike: {
    steps: [step(30, 20, 100), step(400, 30, 180), step(30, 30, 90)],
    tvs: 3,
    judges: 12,
    reviewers: 2,
    gameSeconds: 150,
  },
  /** Finds the limit: more viewers until a limit is broken, then stops. */
  stress: {
    steps: [25, 50, 100, 200, 300, 450, 600, 800, 1000].map((n) => step(n, 30, 90)),
    tvs: 3,
    judges: 12,
    reviewers: 3,
    gameSeconds: 150,
    stopAtLimit: true,
  },
}
