import { computed, ref, watch, type Ref } from 'vue'

interface Shortcuts {
  readonly?: boolean
  save?: () => void
  duplicate?: () => void
}

/**
 * Editor state shared by the visual builders: the JSON text stays the single source of truth
 * (the JSON editor edits the same text); this adds undo and redo, the current selection and
 * positions of blocks the user dragged (cleared whenever blocks move between columns, so the
 * automatic layout takes over again).
 *
 * Changes made to the text outside the builder ("Load example", typing JSON) are undo steps too.
 * While `coalesce` returns true (typing), consecutive ones are a single step.
 */
export function useBuilderState(text: Ref<string>, coalesce: () => boolean = () => false) {
  const selected = ref<string | null>(null)
  const positions = ref(new Map<string, { x: number; y: number }>())
  const history = ref<string[]>([])
  const future = ref<string[]>([])
  /** The text this builder wrote last; any other value came from outside. */
  let own = text.value
  let typing = false

  function remember(previous: string) {
    history.value = [...history.value.slice(-99), previous]
    future.value = []
  }

  function write(next: string) {
    own = next
    typing = false
    text.value = next
  }

  watch(
    text,
    (next, previous) => {
      if (next === own) return
      if (!(typing && coalesce())) remember(previous)
      typing = coalesce()
      own = next
      positions.value = new Map()
    },
    { flush: 'sync' },
  )

  function apply(next: unknown, options: { select?: string | null; relayout?: boolean } = {}) {
    const json = JSON.stringify(next, null, 2)
    if (json !== text.value) {
      remember(text.value)
      write(json)
      if (options.relayout ?? true) positions.value = new Map()
    }
    if (options.select !== undefined) selected.value = options.select
  }

  function step(from: Ref<string[]>, to: Ref<string[]>) {
    const next = from.value.at(-1)
    if (next === undefined) return
    from.value = from.value.slice(0, -1)
    to.value = [...to.value, text.value]
    write(next)
    positions.value = new Map()
  }
  const undo = () => step(history, future)
  const redo = () => step(future, history)

  function move(id: string, x: number, y: number) {
    positions.value = new Map(positions.value).set(id, { x, y })
  }

  /** Ctrl/Cmd with S anywhere; Z, Shift+Z (or Y) and D outside form fields. */
  function onKeydown(e: KeyboardEvent, { readonly, save, duplicate }: Shortcuts = {}) {
    if (readonly || !(e.metaKey || e.ctrlKey) || e.altKey) return
    const key = e.key.toLowerCase()
    if (key === 's' && save) {
      e.preventDefault()
      // A field commits when it loses focus: include what was just typed.
      const field = document.activeElement
      if (field instanceof HTMLInputElement) field.blur()
      return save()
    }
    if ((e.target as HTMLElement).closest('input, textarea, select')) return
    const action =
      key === 'z' ? (e.shiftKey ? redo : undo) : key === 'y' ? redo : key === 'd' ? duplicate : null
    if (!action) return
    e.preventDefault()
    action()
  }

  return {
    selected,
    positions,
    canUndo: computed(() => history.value.length > 0),
    canRedo: computed(() => future.value.length > 0),
    apply,
    undo,
    redo,
    move,
    onKeydown,
  }
}
