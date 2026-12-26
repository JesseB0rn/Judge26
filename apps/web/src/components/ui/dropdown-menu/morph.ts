import {
  createCommentVNode,
  defineComponent,
  getCurrentInstance,
  onBeforeUnmount,
  onMounted,
} from 'vue'

/** The start and length of a box along one axis, in px. */
interface Span {
  start: number
  size: number
}

/**
 * Along one axis: how much to cut off each end of the menu so that only the part at the trigger
 * is left. For a menu beside its trigger that is the edge facing it.
 */
export function morphAxis(trigger: Span, menu: Span) {
  const before = trigger.start - menu.start
  const after = menu.start + menu.size - (trigger.start + trigger.size)
  if (before + trigger.size <= 0) return { start: 0, end: menu.size }
  if (after + trigger.size <= 0) return { start: menu.size, end: 0 }
  return { start: Math.max(0, before), end: Math.max(0, after) }
}

/** Tells the `j-menu` animations (main.css) where the button is that the menu unfolds from. */
function measure(menu: HTMLElement) {
  const trigger = document.getElementById(menu.getAttribute('aria-labelledby') ?? '')
  if (!trigger) return
  const from = trigger.getBoundingClientRect()
  const to = menu.getBoundingClientRect()
  const x = morphAxis({ start: from.left, size: from.width }, { start: to.left, size: to.width })
  const y = morphAxis({ start: from.top, size: from.height }, { start: to.top, size: to.height })
  menu.style.setProperty('--menu-inset', `${y.start}px ${x.end}px ${y.end}px ${x.start}px`)
}

/** Marks the item someone chose, so it stays lit while the menu closes. */
function markChosen(menu: HTMLElement, event: Event) {
  for (const item of menu.querySelectorAll('[data-chosen]')) item.removeAttribute('data-chosen')
  const item = (event.target as Element).closest('[role^="menuitem"]:not([data-disabled])')
  if (!item) return
  item.setAttribute('data-chosen', '')
  // An item can keep the menu open; then a later Escape must not light it up.
  requestAnimationFrame(() => {
    if (menu.dataset.state === 'open') item.removeAttribute('data-chosen')
  })
}

/**
 * Renders nothing. Placed inside a menu's content, it lives exactly as long as the open menu
 * and connects it to its trigger.
 */
export const MenuMorph = defineComponent({
  name: 'MenuMorph',
  setup() {
    const instance = getCurrentInstance()
    let menu: HTMLElement | null = null
    let observer: MutationObserver | undefined
    const onClick = (event: Event) => menu && markChosen(menu, event)

    onMounted(() => {
      menu = (instance?.proxy?.$el as Node | undefined)?.parentElement ?? null
      if (!menu) return
      menu.addEventListener('click', onClick, true)
      if (menu.style.animationName !== 'none') return measure(menu)
      // Reka UI holds the animation with an inline `none` until the menu is in place. The
      // observer runs before the next paint, so the first frame already starts at the button.
      observer = new MutationObserver(() => {
        if (!menu || menu.style.animationName === 'none') return
        observer?.disconnect()
        measure(menu)
      })
      observer.observe(menu, { attributes: true, attributeFilter: ['style'] })
    })
    onBeforeUnmount(() => {
      observer?.disconnect()
      menu?.removeEventListener('click', onClick, true)
    })
    return () => createCommentVNode('menu-morph')
  },
})
