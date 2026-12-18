import { useSyncExternalStore } from 'react';

import type { Bindable } from './ViewModel';

export const useViewModel = <ViewState extends object>(viewModel: Bindable<ViewState>): Readonly<ViewState> => {
    return useSyncExternalStore(viewModel.subscribe, viewModel.getSnapshot);
};

const subscribeToNothing = () => {
    return () => {};
};

const getNothing = () => {
    return undefined;
};

/** For a child view model that only exists in some states, such as a menu that is only set while it's open. */
export const useOptionalViewModel = <ViewState extends object>(
    viewModel: Bindable<ViewState> | undefined
): Readonly<ViewState> | undefined => {
    return useSyncExternalStore(viewModel?.subscribe ?? subscribeToNothing, viewModel?.getSnapshot ?? getNothing);
};
