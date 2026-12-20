import { configureStore } from '@reduxjs/toolkit';

import { apiStatusReducer } from '@proton/account/apiStatus';
import { ignoredActions, ignoredPaths } from '@proton/redux-shared-store/sharedSerializable';

/** Minimal store: the shared API provider keeps its online/offline status here. */
export const setupStore = () =>
    configureStore({
        reducer: { ...apiStatusReducer },
        devTools: process.env.NODE_ENV !== 'production',
        middleware: (getDefaultMiddleware) =>
            getDefaultMiddleware({
                serializableCheck: {
                    ignoredActions: [...ignoredActions],
                    ignoredPaths: [...ignoredPaths],
                },
            }),
    });
