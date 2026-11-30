import type { ThunkAction, UnknownAction } from '@reduxjs/toolkit';

import type { ProtonThunkArguments } from '@proton/redux-shared-store-types/interface';
import { approveSessionVerification, denySessionVerification } from '@proton/shared/lib/api/verify';

import { type SessionVerificationState, fetchSessionVerificationRequests, sessionVerificationSlice } from './slice';

type SessionVerificationThunk = ThunkAction<
    Promise<void>,
    SessionVerificationState,
    ProtonThunkArguments,
    UnknownAction
>;

const answerRequest =
    (config: object, uid: string): SessionVerificationThunk =>
    async (dispatch, _, { api }) => {
        try {
            await api(config);
        } catch (error) {
            // Another session may have answered first, so get the list the server has now
            void dispatch(fetchSessionVerificationRequests());
            throw error;
        }
        dispatch(sessionVerificationSlice.actions.removeRequest(uid));
    };

export const approveSessionVerificationRequest = (uid: string) => answerRequest(approveSessionVerification(uid), uid);

export const denySessionVerificationRequest = (uid: string) => answerRequest(denySessionVerification(uid), uid);
