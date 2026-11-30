/**
 * For tests: happy-dom runs no CSS animation, so `Element.getAnimations` answers with stand-ins, `timings` per element,
 * by class name, each with the effect target and timing animationClock.ts reads.
 */
export function stubAnimations(timings: Record<string, { duration: number; direction?: PlaybackDirection }[]>) {
  return vi.spyOn(Element.prototype, 'getAnimations').mockImplementation(function (this: Element, options) {
    const elements = [this, ...(options?.subtree ? this.querySelectorAll('*') : [])]
    return elements.flatMap((element) =>
      Object.entries(timings)
        .filter(([className]) => element.classList.contains(className))
        .flatMap(([, list]) =>
          list.map(({ duration, direction = 'normal' }) => ({
            effect: { target: element, getTiming: () => ({ duration, direction }) },
          })),
        ),
    ) as unknown as Animation[]
  })
}
