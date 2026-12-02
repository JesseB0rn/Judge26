import { onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue'
import { useRoute } from 'vue-router'
import { getReviewCount } from '@/modules/judging/api'

const INTERVAL_MS = 60_000

/**
 * Score sheets waiting for review, for the Review badge in the navigation (D2-04, ANI-12). Asks
 * the server when the page changes, when the window comes back into focus and once a minute;
 * nothing while `enabled` is false. A failed request keeps the last count.
 */
export function useReviewCount(enabled: Ref<boolean> | (() => boolean)) {
  const route = useRoute()
  const waiting = ref(0)
  const on = () => (typeof enabled === 'function' ? enabled() : enabled.value)
  let timer: ReturnType<typeof setInterval> | undefined

  async function refresh() {
    if (!on()) {
      waiting.value = 0
      return
    }
    try {
      waiting.value = (await getReviewCount()).waiting
    } catch {
      // Keep the last count; the badge is a hint, the Review page has the truth.
    }
  }
  const onVisible = () => document.visibilityState === 'visible' && void refresh()

  onMounted(() => {
    void refresh()
    timer = setInterval(refresh, INTERVAL_MS)
    document.addEventListener('visibilitychange', onVisible)
  })
  onBeforeUnmount(() => {
    if (timer) clearInterval(timer)
    document.removeEventListener('visibilitychange', onVisible)
  })
  watch(() => route.path, refresh)
  watch(on, refresh)

  return { waiting, refresh }
}
