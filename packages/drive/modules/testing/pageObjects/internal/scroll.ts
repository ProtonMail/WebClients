import type { PageDriver, PageLocator } from './driver';

// The scroll helpers of the e2e tests (tests/drive/utils/scrollHelper.ts), for the windowed lists: only the rows on
// screen are in the page, so scrolling is the only way to reveal the others.

/** True when the scroll root is missing (unmounted) or not visible. */
const isScrollContainerGone = async (driver: PageDriver, container: PageLocator) =>
    (await driver.actions.count(container)) === 0 || !(await driver.actions.isVisible(container));

/** Resets the scroll of `container` to the top. */
export const resetScroll = async (driver: PageDriver, container: PageLocator) => {
    if (await isScrollContainerGone(driver, container)) {
        return;
    }
    // Does not wait for the node, so a container unmounting after the check above is a no-op.
    await driver.actions.evaluateAll(container, (nodes) => nodes.forEach((node) => node.scrollTo(0, 0)), undefined);
};

/** Scrolls `container` down by one page. */
const scrollDown = async (driver: PageDriver, container: PageLocator) => {
    if (await isScrollContainerGone(driver, container)) {
        return;
    }
    await driver.actions.evaluateAll(
        container,
        (nodes) => nodes.forEach((node) => node.scrollTo(0, node.scrollTop + node.clientHeight)),
        undefined
    );
    // Lets the windowed list render the rows at the new scroll position.
    await driver.actions.evaluateAll(
        container,
        () => new Promise((resolve) => requestAnimationFrame(resolve)),
        undefined
    );
};

/** Reads scrollTop without waiting when the node is already gone. */
const getScrollTopIfAttached = async (driver: PageDriver, container: PageLocator): Promise<number | null> => {
    const [scrollTop] = await driver.actions.evaluateAll(
        container,
        (nodes) => nodes.map((node) => node.scrollTop),
        undefined
    );
    return scrollTop ?? null;
};

/**
 * Scrolls until `itemRow` is visible, or the whole container was scrolled through, as Playwright's
 * `scrollIntoViewIfNeeded` but for windowed lists. It does not throw, and always runs `action` (typically a check), even
 * when the container is hidden.
 */
export const scrollIntoViewHelper = async (
    driver: PageDriver,
    itemRow: PageLocator,
    container: PageLocator,
    action?: () => Promise<void>
) => {
    if (await isScrollContainerGone(driver, container)) {
        await action?.();
        return;
    }

    await action?.();

    if (await driver.actions.isVisible(itemRow)) {
        return;
    }

    await resetScroll(driver, container);

    let position = -1;
    // No evaluate in the while condition: the container can unmount between iterations.
    while (true) {
        const scrollTop = await getScrollTopIfAttached(driver, container);
        if (scrollTop === null) {
            await action?.();
            return;
        }
        if (position === scrollTop) {
            break;
        }
        position = scrollTop;

        await action?.();

        if (await driver.actions.isVisible(itemRow)) {
            return;
        }
        if (await isScrollContainerGone(driver, container)) {
            return;
        }
        await scrollDown(driver, container);
    }
};

/**
 * Runs `action` for each page of `container`, scrolling one page at a time to its end. It only walks what is already
 * loaded.
 */
export const callForEachScrollablePage = async (
    driver: PageDriver,
    container: PageLocator,
    action: () => Promise<unknown>
) => {
    // Still runs `action` when the list is already gone (an empty list), so callers check the rows.
    if (await isScrollContainerGone(driver, container)) {
        await action();
        return;
    }

    await resetScroll(driver, container);

    let position = -1;
    while (true) {
        const scrollTop = await getScrollTopIfAttached(driver, container);
        if (scrollTop === null) {
            await action();
            return;
        }
        if (position === scrollTop) {
            break;
        }
        position = scrollTop;

        await action();

        if (await isScrollContainerGone(driver, container)) {
            return;
        }
        await scrollDown(driver, container);
    }
};
