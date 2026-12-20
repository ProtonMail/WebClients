import { DONE_STAY, MIN_STAY, QUIET, REST, chooseFollowedPage } from './following';

const NOW = 100_000;
const choose = (open: number, arrivals: [number, number][], { isOpenDone = false, next = -1, openedAt = 0 } = {}) =>
    chooseFollowedPage({ open, openedAt, now: NOW, arrivals: new Map(arrivals), isOpenDone, next });

describe('chooseFollowedPage', () => {
    it('stays while translations arrive on the open page', () => {
        expect(
            choose(1, [
                [1, NOW - 200],
                [4, NOW - 100],
            ])
        ).toBe(1);
    });

    it('goes on to the nearest page where translations arrive once the open one is quiet', () => {
        expect(
            choose(1, [
                [1, NOW - QUIET - 10],
                [4, NOW - 100],
                [3, NOW - 500],
                [6, NOW - 50],
            ])
        ).toBe(3);
    });

    it('stays a while after turning to a page, and never turns back', () => {
        expect(
            choose(
                1,
                [
                    [1, NOW - 10_000],
                    [4, NOW - 100],
                ],
                { openedAt: NOW - MIN_STAY + 100 }
            )
        ).toBe(1);
        expect(
            choose(5, [
                [5, NOW - 10_000],
                [2, NOW - 100],
            ])
        ).toBe(5);
    });

    it('waits on an unfinished page when nothing arrives anywhere', () => {
        expect(
            choose(
                2,
                [
                    [2, NOW - 10_000],
                    [3, NOW - 9000],
                ],
                { next: 3 }
            )
        ).toBe(2);
    });

    it('turns on from a finished page after a moment, to the nearest page with work', () => {
        expect(choose(2, [[2, NOW - REST + 50]], { isOpenDone: true, next: 3 })).toBe(2);
        expect(choose(2, [[2, NOW - REST - 50]], { isOpenDone: true, next: 3 })).toBe(3);
        expect(
            choose(
                2,
                [
                    [2, NOW - REST - 50],
                    [5, NOW - 100],
                ],
                { isOpenDone: true, next: 7 }
            )
        ).toBe(5);
        expect(choose(8, [[8, NOW - REST - 50]], { isOpenDone: true, next: -1 })).toBe(8);
    });

    it('shows a page that was finished already for a moment before turning on', () => {
        expect(choose(4, [], { isOpenDone: true, next: 6, openedAt: NOW - DONE_STAY + 100 })).toBe(4);
        expect(choose(4, [], { isOpenDone: true, next: 6, openedAt: NOW - DONE_STAY - 100 })).toBe(6);
    });
});
