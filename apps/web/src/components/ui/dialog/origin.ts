import {
  createCommentVNode,
  defineComponent,
  getCurrentInstance,
  onMounted,
  type ComponentPublicInstance,
} from 'vue'

/** The middle of the control last used on the page, not in a dialog. */
let origin: { x: number; y: number } | undefined

function remember(event: Event) {
  if (event instanceof KeyboardEvent && event.key !== 'Enter' && event.key !== ' ') return
  const target = event.target
  if (!(target instanceof Element)) return
  // A press in a dialog does not change where that dialog came from.
  if (target.closest('[role=dialog], [role=alertdialog]')) return
  const control = target.closest('a, button, summary, [role=button], [role^=menuitem]')
  const box = control?.getBoundingClientRect()
  origin = box && { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}
if (typeof document !== 'undefined')
  for (const type of ['pointerdown', 'keydown']) document.addEventListener(type, remember, true)

/**
 * Renders nothing. Placed inside a dialog's content, it tells the `j-dialog` animations
 * (main.css) which button the dialog grows out of and shrinks back into.
 */
export const DialogOrigin = defineComponent({
  name: 'DialogOrigin',
  setup() {
    const instance = getCurrentInstance()
    onMounted(() => {
      const proxy = instance?.proxy as ComponentPublicInstance | null | undefined
      const dialog = (proxy?.$el as Node | undefined)?.parentElement
      if (!dialog || !origin) return
      // Dialogs are centered on the screen, whatever their size.
      dialog.style.transformOrigin = `calc(50% + ${origin.x - innerWidth / 2}px) calc(50% + ${origin.y - innerHeight / 2}px)`
    })
    return () => createCommentVNode('dialog-origin')
  },
})
