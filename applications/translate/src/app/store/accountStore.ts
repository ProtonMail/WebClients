import type { TypedStartListening } from '@reduxjs/toolkit';
import { combineReducers, configureStore, createListenerMiddleware } from '@reduxjs/toolkit';

import { startAccountSessionsListener } from '@proton/account/accountSessions/listener';
import { samlReducer } from '@proton/account/samlSSO';
import { startCoreEventLoopV6Listening } from '@proton/redux-shared-store/eventLoop/coreEventLoopV6';
import { startSharedListening } from '@proton/redux-shared-store/sharedListeners';
import { sharedReducers } from '@proton/redux-shared-store/sharedReducers';
import { ignoredActions, ignoredPaths } from '@proton/redux-shared-store/sharedSerializable';

import { type TranslateThunkArguments, extraThunkArguments } from './thunk';

const rootReducer = combineReducers({ ...sharedReducers, ...samlReducer });

type AccountState = ReturnType<typeof rootReducer>;

export const setupAccountStore = () => {
    const listenerMiddleware = createListenerMiddleware({ extra: extraThunkArguments });

    const store = configureStore({
        reducer: rootReducer,
        devTools: process.env.NODE_ENV !== 'production',
        middleware: (getDefaultMiddleware) =>
            getDefaultMiddleware({
                serializableCheck: {
                    ignoredActions: [...ignoredActions],
                    ignoredPaths: [...ignoredPaths],
                },
                thunk: { extraArgument: extraThunkArguments },
            }).prepend(listenerMiddleware.middleware),
    });

    const startListening = listenerMiddleware.startListening as TypedStartListening<
        AccountState,
        typeof store.dispatch,
        TranslateThunkArguments
    >;
    startCoreEventLoopV6Listening(startListening);
    startSharedListening(startListening);
    // The other signed-in accounts, for the account menu.
    startAccountSessionsListener(startListening);

    return store;
};

export const extendStore = (newThunkArguments: Partial<TranslateThunkArguments>) => {
    Object.assign(extraThunkArguments, newThunkArguments);
};
