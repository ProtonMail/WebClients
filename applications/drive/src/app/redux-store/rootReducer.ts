import { combineReducers } from '@reduxjs/toolkit';

import { sessionVerificationReducer } from '@proton/account-security/sessionVerification/slice';
import { breachesCountReducer } from '@proton/account/breaches/breachNotificationsSlice';
import { offersDeliveryReducer } from '@proton/offers-delivery/store/slice';
import { sharedReducers } from '@proton/redux-shared-store/sharedReducers';

export const rootReducer = combineReducers({
    ...sharedReducers,
    ...offersDeliveryReducer,
    ...breachesCountReducer,
    ...sessionVerificationReducer,
});

export type DriveState = ReturnType<typeof rootReducer>;
