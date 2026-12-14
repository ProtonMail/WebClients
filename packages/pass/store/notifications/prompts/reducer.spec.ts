import { promptDismissed, promptShown, promptsReset } from './actions';
import reducer, { INITIAL_PROMPTS_STATE } from './reducer';

describe('prompts reducer', () => {
    test('records a first dismissal on the prompt group', () => {
        const next = reducer(INITIAL_PROMPTS_STATE, promptDismissed('offline-onpage', 1000));
        expect(next).toEqual({ dismissals: { 'offline-setup': { count: 1, lastDismissedAt: 1000 } }, shownAt: {} });
    });

    test('shares the group entry between the prompts of a group', () => {
        const state = { dismissals: { 'offline-setup': { count: 1, lastDismissedAt: 1000 } }, shownAt: {} };
        const next = reducer(state, promptDismissed('offline-banner', 2000));
        expect(next).toEqual({ dismissals: { 'offline-setup': { count: 2, lastDismissedAt: 2000 } }, shownAt: {} });
    });

    test('records the last display per prompt', () => {
        const state = { dismissals: {}, shownAt: { 'offline-banner': 500, 'offline-onpage': 1000 } };
        const next = reducer(state, promptShown('offline-onpage', 2000));
        expect(next).toEqual({ dismissals: {}, shownAt: { 'offline-banner': 500, 'offline-onpage': 2000 } });
    });

    test('wipes the ledger on reset', () => {
        const state = { dismissals: { 'offline-setup': { count: 1, lastDismissedAt: 1000 } }, shownAt: {} };
        expect(reducer(state, promptsReset())).toEqual({ dismissals: {}, shownAt: {} });
    });

    test('ignores unrelated actions', () => {
        const state = { dismissals: { 'offline-setup': { count: 1, lastDismissedAt: 1000 } }, shownAt: {} };
        expect(reducer(state, { type: 'unrelated' })).toBe(state);
    });
});
