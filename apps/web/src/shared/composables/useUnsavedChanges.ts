import { onBeforeUnmount, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { t } from '@/i18n'
import { confirmAction } from '@/shared/confirm'

/**
 * Asks before unsaved edits are lost: when another page of the app is opened, and through the
 * browser's own question when the tab is closed or reloaded. Call `confirmDiscard` before
 * replacing the edits inside the page. Changes of the query (tabs, filters) keep the page.
 */
export function useUnsavedChanges(unsaved: () => boolean) {
  const confirmDiscard = async () =>
    !unsaved() ||
    confirmAction({
      title: t('diagram.discardTitle'),
      description: t('diagram.discardText'),
      confirmLabel: t('diagram.discard'),
      destructive: true,
    })

  function onBeforeUnload(e: BeforeUnloadEvent) {
    if (unsaved()) e.preventDefault()
  }

  const removeGuard = useRouter().beforeEach((to, from) =>
    to.path === from.path ? true : confirmDiscard(),
  )
  onMounted(() => window.addEventListener('beforeunload', onBeforeUnload))
  onBeforeUnmount(() => {
    removeGuard()
    window.removeEventListener('beforeunload', onBeforeUnload)
  })
  return { confirmDiscard }
}
