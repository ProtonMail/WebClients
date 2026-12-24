import { endLoadingState, startLoadingState } from './loadingState';

describe('loadingState', () => {
    it('counts a started load', () => {
        expect(startLoadingState({ pendingLoads: 1 })).toEqual({ pendingLoads: 2, isLoading: true });
    });

    it('stays loading until the last load ends, then has loaded', () => {
        expect(endLoadingState({ pendingLoads: 2, hasEverLoaded: false })).toEqual({
            pendingLoads: 1,
            isLoading: true,
            hasEverLoaded: false,
        });
        expect(endLoadingState({ pendingLoads: 1, hasEverLoaded: false })).toEqual({
            pendingLoads: 0,
            isLoading: false,
            hasEverLoaded: true,
        });
    });

    it('never counts below zero and keeps having loaded', () => {
        expect(endLoadingState({ pendingLoads: 0, hasEverLoaded: true })).toEqual({
            pendingLoads: 0,
            isLoading: false,
            hasEverLoaded: true,
        });
    });
});
