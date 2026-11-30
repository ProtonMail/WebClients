import { serverTimeWithUpdateTimestamp } from '@protontech/crypto';

import { serverEvent } from '@proton/account/eventLoop';
import type { SharedStartListening } from '@proton/redux-shared-store-types/interface';

import {
    type SessionVerificationState,
    fetchSessionVerificationRequests,
    selectSessionVerificationRequests,
    sessionVerificationSlice,
} from './slice';

/** Drops each request when it expires, which the backend sends no event for */
export const sessionVerificationListener = (startListening: SharedStartListening<SessionVerificationState>) => {
    startListening({
        predicate: (_, currentState, previousState) =>
            selectSessionVerificationRequests(currentState) !== selectSessionVerificationRequests(previousState),
        effect: async (_, listenerApi) => {
            listenerApi.cancelActiveListeners();
            const requests = selectSessionVerificationRequests(listenerApi.getState());
            if (!requests.length) {
                return;
            }
            const nextExpiry = Math.min(...requests.map(({ ExpiresAt }) => ExpiresAt));
            // ExpiresAt is server time, which the device clock can be far from. The stored server time
            // stands still between responses, so move it on by the time passed since.
            const { serverTime, serverTimeUpdatedAt } = serverTimeWithUpdateTimestamp();
            const serverNow = +serverTime + Date.now() - +serverTimeUpdatedAt;
            await listenerApi.delay(nextExpiry * 1000 - serverNow);
            listenerApi.dispatch(sessionVerificationSlice.actions.removeExpiredRequests(nextExpiry));
        },
    });
};

export const sessionVerificationEventLoopV5Listener = (
    startListening: SharedStartListening<SessionVerificationState>
) => {
    startListening({
        actionCreator: serverEvent,
        effect: (action, listenerApi) => {
            if (action.payload.SessionVerification) {
                void listenerApi.dispatch(fetchSessionVerificationRequests());
            }
        },
    });
};
