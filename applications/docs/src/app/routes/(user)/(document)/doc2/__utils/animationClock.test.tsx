import { syncAnimationsToClock } from './animationClock'
import { stubAnimations } from './stubAnimations'

describe('syncAnimationsToClock', () => {
  afterEach(() => vi.restoreAllMocks())

  function bar() {
    const root = document.createElement('div')
    root.innerHTML = '<div class="move"><div class="stretch"></div></div>'
    return root
  }

  test("delays each animation by minus the clock's point in its cycle, there and back for an alternate one", () => {
    stubAnimations({ move: [{ duration: 1400, direction: 'alternate' }], stretch: [{ duration: 1000 }] })
    const root = bar()

    syncAnimationsToClock(root, 10_000)

    // 10 000 ms into a 2 800 ms cycle is 1 600 ms in; into a 1 000 ms cycle, 0 ms in
    expect(root.querySelector<HTMLElement>('.move')!.style.animationDelay).toBe('-1600ms')
    expect(root.querySelector<HTMLElement>('.stretch')!.style.animationDelay).toBe('0ms')
  })

  test("gives an element's animations their delays in its animation-name order", () => {
    stubAnimations({ move: [{ duration: 1400 }, { duration: 3000, direction: 'alternate-reverse' }] })
    const root = bar()

    syncAnimationsToClock(root, 4_500)

    expect(root.querySelector<HTMLElement>('.move')!.style.animationDelay).toBe('-300ms, -4500ms')
  })

  test('leaves a bar with no running animation, such as under reduced motion, as it is', () => {
    stubAnimations({})
    const root = bar()

    syncAnimationsToClock(root, 10_000)

    expect(root.querySelector<HTMLElement>('.move')!.style.animationDelay).toBe('')
  })
})
