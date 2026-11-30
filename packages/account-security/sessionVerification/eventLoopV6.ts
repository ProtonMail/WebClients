import type { CoreEventLoopV6Callback } from '@proton/account/coreEventLoop/interface';

import { type SessionVerificationState, fetchSessionVerificationRequests } from './slice';

export const sessionVerificationLoop: CoreEventLoopV6Callback<SessionVerificationState> = ({ event, dispatch }) => {
    if (event.SessionVerification) {
        return dispatch(fetchSessionVerificationRequests());
    }
};
