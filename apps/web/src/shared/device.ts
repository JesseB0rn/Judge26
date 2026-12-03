import { onBeforeUnmount, watch, type WatchSource } from 'vue'

/**
 * What a phone can do that paper cannot (E4-01, ANI-81): a tap you feel, a screen that stays on.
 * Both are progressive: where the browser has neither, nothing happens.
 */

/** Short taps: `start` and `stop` differ so a judge feels which one happened. */
const PATTERNS = { tap: 18, start: 30, stop: [30, 60, 30] } as const

export function haptic(kind: keyof typeof PATTERNS = 'tap') {
  try {
    navigator.vibrate?.(PATTERNS[kind] as number | number[])
  } catch {
    // Some browsers throw when vibration is blocked by policy; a missing tap is fine.
  }
}

interface Sentinel {
  release(): Promise<void>
  addEventListener?(type: 'release', cb: () => void): void
}

/**
 * Keeps the screen on while `active` is true. The browser drops the lock when the page is
 * hidden; it is taken again when the page comes back and `active` still holds.
 */
export function useWakeLock(active: WatchSource<boolean>) {
  let sentinel: Sentinel | null = null
  let wanted = false
  const lock = (
    navigator as Navigator & { wakeLock?: { request(type: 'screen'): Promise<Sentinel> } }
  ).wakeLock

  async function acquire() {
    if (!lock || sentinel || document.visibilityState !== 'visible') return
    try {
      const s = await lock.request('screen')
      if (!wanted) return void s.release().catch(() => {})
      sentinel = s
      s.addEventListener?.('release', () => {
        if (sentinel === s) sentinel = null
      })
    } catch {
      // Denied (battery saver, no user gesture yet): the screen just follows its own timeout.
    }
  }
  function release() {
    const s = sentinel
    sentinel = null
    void s?.release().catch(() => {})
  }
  const onVisible = () => {
    if (wanted && document.visibilityState === 'visible') void acquire()
  }

  watch(
    active,
    (on) => {
      wanted = on
      if (on) void acquire()
      else release()
    },
    { immediate: true },
  )
  document.addEventListener('visibilitychange', onVisible)
  onBeforeUnmount(() => {
    wanted = false
    document.removeEventListener('visibilitychange', onVisible)
    release()
  })
}
