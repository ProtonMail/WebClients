/**
 * Loading state of a store that counts its loads in progress: it stays
 * loading until the last one ends, and has loaded once one ended with no
 * other in progress. Use with the store's set, e.g. set(startLoadingState).
 */
type LoadingState = {
    pendingLoads: number;
    isLoading: boolean;
    hasEverLoaded: boolean;
};

export const startLoadingState = (state: Pick<LoadingState, 'pendingLoads'>): Omit<LoadingState, 'hasEverLoaded'> => ({
    pendingLoads: state.pendingLoads + 1,
    isLoading: true,
});

export const endLoadingState = (state: Pick<LoadingState, 'pendingLoads' | 'hasEverLoaded'>): LoadingState => {
    const pendingLoads = Math.max(0, state.pendingLoads - 1);
    const isLoading = pendingLoads > 0;
    return { pendingLoads, isLoading, hasEverLoaded: state.hasEverLoaded || !isLoading };
};
