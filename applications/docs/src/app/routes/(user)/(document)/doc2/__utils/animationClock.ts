/**
 * Starts the animations of `element` and of everything in it at the point of their cycle the clock gives: each gets a
 * negative animation-delay, -(now % cycle), so one mounted later, on this page or after a navigation, goes on where
 * the one it replaces was. The durations are the stylesheet's, read from the running animations, so there is no copy
 * of them; an `alternate` animation's cycle goes there and back. Called once, at mount: a later call would move a
 * running animation. `public/assets/doc2-boot.js` does the same for app.ejs's static screens, before the app runs.
 */
export function syncAnimationsToClock(element: Element, now = Date.now()): void {
  if (typeof element.getAnimations !== 'function') {
    return
  }
  const delays = new Map<HTMLElement, string[]>()
  for (const animation of element.getAnimations({ subtree: true })) {
    const effect = animation.effect as KeyframeEffect | null
    const target = effect?.target
    if (!(target instanceof HTMLElement)) {
      continue
    }
    const { duration, direction } = effect!.getTiming()
    const cycle =
      direction === 'alternate' || direction === 'alternate-reverse' ? Number(duration) * 2 : Number(duration)
    // In the element's animation-name order, so each delay meets its animation
    delays.set(target, [...(delays.get(target) ?? []), cycle > 0 ? `${-(now % cycle)}ms` : '0ms'])
  }
  delays.forEach((elementDelays, target) => {
    target.style.animationDelay = elementDelays.join(', ')
  })
}
