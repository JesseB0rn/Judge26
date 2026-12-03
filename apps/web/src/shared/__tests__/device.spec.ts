import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import { mount } from '@vue/test-utils'
import { flushPromises } from '@vue/test-utils'
import { haptic, useWakeLock } from '../device'

describe('device (E4-01)', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    Reflect.deleteProperty(navigator, 'wakeLock')
    Reflect.deleteProperty(navigator, 'vibrate')
  })

  it('taps differently for start and stop, and is silent where vibration is missing', () => {
    const vibrate = vi.fn<(pattern: number | number[]) => boolean>(() => true)
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true })
    haptic('start')
    haptic('stop')
    expect(vibrate.mock.calls).toEqual([[30], [[30, 60, 30]]])
    Reflect.deleteProperty(navigator, 'vibrate')
    expect(() => haptic()).not.toThrow()
  })

  it('holds the screen on while active, and takes the lock again when the page returns', async () => {
    const release = vi.fn<() => Promise<void>>(() => Promise.resolve())
    const request = vi.fn<(type: string) => Promise<{ release: typeof release }>>(() =>
      Promise.resolve({ release }),
    )
    Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true })
    const on = ref(false)
    const wrapper = mount(
      defineComponent({
        setup() {
          useWakeLock(on)
          return () => h('div')
        },
      }),
    )
    expect(request).not.toHaveBeenCalled()
    on.value = true
    await nextTick()
    await flushPromises()
    expect(request).toHaveBeenCalledWith('screen')
    on.value = false
    await nextTick()
    expect(release).toHaveBeenCalledTimes(1)

    on.value = true
    await nextTick()
    await flushPromises()
    expect(request).toHaveBeenCalledTimes(2)
    wrapper.unmount()
    expect(release).toHaveBeenCalledTimes(2)
  })
})
