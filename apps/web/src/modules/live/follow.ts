import { ref } from 'vue'

/**
 * Followed teams (E4-04, "follow a team"): a star on the live ranking pins a team above it.
 * Kept on this device only (localStorage): no account, nothing sent anywhere, no notifications.
 */
const KEY = 'judge26.followed'
const MAX = 20

function read(): string[] {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []
  } catch {
    return []
  }
}

const followed = ref<string[]>(read())

/** The followed team ids, shared by every ranking on the page. */
export function useFollowed() {
  function toggle(team: string) {
    followed.value = followed.value.includes(team)
      ? followed.value.filter((t) => t !== team)
      : [team, ...followed.value].slice(0, MAX)
    try {
      localStorage.setItem(KEY, JSON.stringify(followed.value))
    } catch {
      // Private mode or full storage: following still works until the page closes.
    }
  }
  return { followed, toggle }
}

/** For tests: forget and re-read. */
export function resetFollowed() {
  followed.value = read()
}
