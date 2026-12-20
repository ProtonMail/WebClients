/**
 * Where a book that follows a translation turns to (`PdfBook.tsx`, `WordTranslation.tsx`). Requests run side by side,
 * so the page the book is open at may wait for a slow one while others are being translated. It never turns back
 * while translating: at the end it goes back to the first page.
 */

/** A page stays open at least this long, in milliseconds, unless it is finished. */
export const MIN_STAY = 3000;
/** Nothing arrived on the open page for this long: something else may be shown. */
export const QUIET = 1500;
/** Translations that arrived this long ago at most show where the work is. */
const RECENT = 3000;
/** A finished page stays this long before the book turns. */
export const REST = 450;
/** A page that was finished when the book turned to it stays this long, to be seen. */
export const DONE_STAY = 1000;

interface Following {
    open: number;
    openedAt: number;
    now: number;
    /** When translations last arrived on each page, or were seen being written there */
    arrivals: ReadonlyMap<number, number>;
    isOpenDone: boolean;
    /** The first page after the open one that isn't all translated, or -1 */
    next: number;
}

export const chooseFollowedPage = ({ open, openedAt, now, arrivals, isOpenDone, next }: Following) => {
    const lastHere = arrivals.get(open) ?? -Infinity;
    const busy = [...arrivals].flatMap(([page, time]) => (page > open && time > now - RECENT ? [page] : []));
    const nearestBusy = busy.length ? Math.min(...busy) : -1;
    if (isOpenDone) {
        if (now - lastHere < REST || now - openedAt < DONE_STAY) {
            return open;
        }
        const after = [nearestBusy, next].filter((page) => page > open);
        return after.length ? Math.min(...after) : open;
    }
    if (now - openedAt < MIN_STAY || now - lastHere < QUIET) {
        return open;
    }
    return nearestBusy > open ? nearestBusy : open;
};
