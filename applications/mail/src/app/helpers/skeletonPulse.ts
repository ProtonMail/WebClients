/**
 * Runs the element's animations on the page's clock instead of from when each element appeared. Every copy of the
 * loading skeleton (app.ejs's static loader, AppLoaderPage, the list's SkeletonItem) then pulses in step, so swapping
 * one for the next doesn't change its brightness, and a one-off fade-in has already finished.
 */
export const syncSkeletonPulse = (element: Element | null) => {
    // jsdom has no Web Animations API
    element?.getAnimations?.({ subtree: true }).forEach((animation) => {
        animation.startTime = 0;
    });
};
