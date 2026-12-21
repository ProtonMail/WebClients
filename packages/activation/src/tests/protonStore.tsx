import { combineReducers, configureStore, createListenerMiddleware } from '@reduxjs/toolkit';

import { addressesReducer } from '@proton/account/addresses';
import { entitlementCatalogReducer } from '@proton/account/entitlementCatalog';
import { userReducer } from '@proton/account/user';
import { calendarsReducer } from '@proton/calendar/calendars';
import { featuresReducer } from '@proton/features/reducer';
import { importerConfigReducer } from '@proton/mail/store/importerConfig';
import { categoriesReducer } from '@proton/mail/store/labels';
import { mailSettingsReducer } from '@proton/mail/store/mailSettings';
import type { ProtonThunkArguments } from '@proton/redux-shared-store-types/interface';

export const extraThunkArguments = {} as ProtonThunkArguments;

const listenerMiddleware = createListenerMiddleware();

const rootReducer = combineReducers({
    ...userReducer,
    ...addressesReducer,
    ...mailSettingsReducer,
    ...categoriesReducer,
    ...importerConfigReducer,
    ...calendarsReducer,
    ...entitlementCatalogReducer,
    features: featuresReducer.reducer,
});
type ActivationState = ReturnType<typeof rootReducer>;
export const setupStore = ({ preloadedState }: { preloadedState?: ActivationState } = {}) => {
    return configureStore({
        preloadedState,
        reducer: rootReducer,
        middleware: (getDefaultMiddleware) =>
            getDefaultMiddleware({
                serializableCheck: {},
                thunk: { extraArgument: extraThunkArguments },
            }).prepend(listenerMiddleware.middleware),
    });
};
