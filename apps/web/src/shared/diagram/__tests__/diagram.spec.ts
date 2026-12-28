import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import { mount } from '@vue/test-utils'
import { HashIcon } from '@lucide/vue'
import BlockDiagram from '../BlockDiagram.vue'
import { clip, nodeHeight, roundedPath, type DiagramNode } from '../types'
import { useBuilderState } from '../useBuilderState'

describe('useBuilderState', () => {
  it('undoes and redoes; a new edit ends redo', () => {
    const text = ref('0')
    const state = useBuilderState(text)
    state.apply(1)
    state.apply(2)
    state.undo()
    expect(text.value).toBe('1')
    expect(state.canRedo.value).toBe(true)
    state.redo()
    expect(text.value).toBe('2')
    state.undo()
    state.apply(3)
    expect(state.canRedo.value).toBe(false)
    state.undo()
    state.undo()
    expect(text.value).toBe('0')
    expect(state.canUndo.value).toBe(false)
  })

  it('changes from outside are undo steps; typing is a single one', () => {
    const text = ref('0')
    const typing = ref(false)
    const state = useBuilderState(text, () => typing.value)
    text.value = 'example'
    typing.value = true
    text.value = 'example1'
    text.value = 'example12'
    state.undo()
    expect(text.value).toBe('example')
    state.undo()
    expect(text.value).toBe('0')
    expect(state.canUndo.value).toBe(false)
  })

  it('leaves the shortcuts of text fields alone, except saving', () => {
    const text = ref('0')
    const state = useBuilderState(text)
    state.apply(1)
    const save = vi.fn<() => void>()
    const press = (key: string, target: HTMLElement) => {
      const event = new KeyboardEvent('keydown', { key, metaKey: true, cancelable: true })
      Object.defineProperty(event, 'target', { value: target })
      state.onKeydown(event, { save })
    }
    press('z', document.createElement('input'))
    expect(text.value).toBe('1')
    press('s', document.createElement('input'))
    expect(save).toHaveBeenCalledOnce()
    press('z', document.createElement('div'))
    expect(text.value).toBe('0')
  })
})

describe('drawing', () => {
  it('rounds corners, less where a side is short, and skips repeated points', () => {
    const p = (x: number, y: number) => ({ x, y })
    expect(roundedPath([p(0, 0), p(40, 0), p(40, 40)])).toBe('M0,0 L30,0 Q40,0 40,10 L40,40')
    expect(roundedPath([p(0, 0), p(40, 0), p(40, 8)])).toBe('M0,0 L36,0 Q40,0 40,4 L40,8')
    expect(roundedPath([p(0, 0), p(9, 0), p(9, 0)])).toBe('M0,0 L9,0')
  })

  it('shortens text and makes room for badges', () => {
    expect(clip('Blocks in the storage area', 100)).toBe('Blocks in the…')
    expect(clip('Tower', 100)).toBe('Tower')
    expect(nodeHeight({ inputs: [], badges: ['Required'] })).toBeGreaterThan(
      nodeHeight({ inputs: [] }),
    )
  })
})

describe('BlockDiagram', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    document.body.replaceChildren()
  })

  const node = (id: string, x: number, extra: Partial<DiagramNode> = {}): DiagramNode => ({
    id,
    x,
    y: 0,
    shape: 'control',
    tone: 'number',
    icon: HashIcon,
    title: id,
    inputs: [],
    output: true,
    ...extra,
  })

  function mountDiagram(canConnect = () => true) {
    vi.spyOn(SVGElement.prototype, 'clientWidth', 'get').mockReturnValue(400)
    vi.spyOn(SVGElement.prototype, 'clientHeight', 'get').mockReturnValue(400)
    return mount(BlockDiagram, {
      attachTo: document.body,
      props: {
        nodes: [
          node('a', 0),
          node('sum', 900, {
            inputs: [{ id: 'in0' }, { id: 'in1', spare: true }],
            enable: true,
          }),
        ],
        wires: [],
        canConnect,
      },
    })
  }
  const wheel = (init: WheelEventInit) => new WheelEvent('wheel', { cancelable: true, ...init })

  /** The main button, which `trigger` cannot set. */
  async function pointer(target: Element, type: string) {
    target.dispatchEvent(new MouseEvent(type, { bubbles: true, button: 0 }))
    await nextTick()
  }

  it('scrolling pans to the edge, then belongs to the page; a pinch zooms', async () => {
    const wrapper = mountDiagram()
    await nextTick()
    await nextTick()
    const svg = wrapper.get('svg').element
    const zoom = () => wrapper.get('button[aria-label="Actual size"]').text()
    expect(zoom()).toBe('80%') // Not shrunk below a readable size, although it does not fit.

    const down = wheel({ deltaY: 50 })
    svg.dispatchEvent(down)
    expect(down.defaultPrevented).toBe(false) // Nothing hidden below.
    const right = wheel({ deltaX: 5000 })
    svg.dispatchEvent(right)
    expect(right.defaultPrevented).toBe(true)
    const further = wheel({ deltaX: 50 })
    svg.dispatchEvent(further)
    expect(further.defaultPrevented).toBe(false)
    expect(zoom()).toBe('80%')

    svg.dispatchEvent(wheel({ deltaY: -20, ctrlKey: true }))
    await nextTick()
    expect(zoom()).toBe('98%')
  })

  it('a wire dropped anywhere on a block uses its free input', async () => {
    const wrapper = mountDiagram()
    document.elementFromPoint = () => wrapper.get('[data-block=sum] .bd-body').element
    await pointer(wrapper.get('[data-output=a]').element, 'pointerdown')
    await pointer(wrapper.get('svg').element, 'pointerup')
    expect(wrapper.emitted('connect')).toEqual([['a', 'sum', 'in1']])
  })

  it('inputs that cannot take the wire step back', async () => {
    const wrapper = mountDiagram(() => false)
    expect(wrapper.findAll('.bd-port-closed')).toHaveLength(0)
    await pointer(wrapper.get('[data-output=a]').element, 'pointerdown')
    expect(wrapper.findAll('.bd-port-closed')).toHaveLength(3)
  })
})
