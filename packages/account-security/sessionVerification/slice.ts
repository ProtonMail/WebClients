import { type PayloadAction, createAsyncThunk, createSlice } from '@reduxjs/toolkit';

import type { ProtonThunkArguments } from '@proton/redux-shared-store-types/interface';
import { getSilentApi } from '@proton/shared/lib/api/helpers/customConfig';
import { getSessionVerifications } from '@proton/shared/lib/api/verify';

const name = 'sessionVerification' as const;

export interface SessionVerificationDetail {
    /** `device`, `location`, `isp` or `ip`; anything else gets a generic icon */
    Icon: string;
    /** Localized by the backend */
    Title: string;
    Value: string;
}

export interface SessionVerificationRequest {
    SessionUID: string;
    LocalizedClientName: string | null;
    ExpiresAt: number;
    Time: number;
    Details: SessionVerificationDetail[];
}

interface SliceState {
    requests: SessionVerificationRequest[];
    /** The latest fetch, so that an older answer can't replace a newer one */
    requestID: string | undefined;
}

export interface SessionVerificationState {
    [name]: SliceState;
}

const initialState: SliceState = {
    requests: [],
    requestID: undefined,
};

export const selectSessionVerificationRequests = (state: SessionVerificationState) => state[name].requests;

export const fetchSessionVerificationRequests = createAsyncThunk<
    SessionVerificationRequest[],
    void,
    { state: SessionVerificationState; extra: ProtonThunkArguments }
>(`${name}/fetch`, async (_, { extra }) => {
    const { SessionVerificationRequests } = await getSilentApi(extra.api)<{
        SessionVerificationRequests: SessionVerificationRequest[];
    }>(getSessionVerifications());
    return SessionVerificationRequests;
});

export const sessionVerificationSlice = createSlice({
    name,
    initialState,
    reducers: {
        removeRequest: (state, action: PayloadAction<string>) => {
            state.requests = state.requests.filter(({ SessionUID }) => SessionUID !== action.payload);
        },
        /** Drops the requests that expire at or before the given time, in seconds */
        removeExpiredRequests: (state, action: PayloadAction<number>) => {
            state.requests = state.requests.filter(({ ExpiresAt }) => ExpiresAt > action.payload);
        },
    },
    extraReducers: (builder) => {
        builder.addCase(fetchSessionVerificationRequests.pending, (state, action) => {
            state.requestID = action.meta.requestId;
        });
        builder.addCase(fetchSessionVerificationRequests.fulfilled, (state, action) => {
            if (action.meta.requestId === state.requestID) {
                state.requests = action.payload;
            }
        });
    },
});

export const sessionVerificationReducer = { [name]: sessionVerificationSlice.reducer };
