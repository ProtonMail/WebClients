import type { PayloadAction } from '@reduxjs/toolkit';
import { createSlice } from '@reduxjs/toolkit';

import type { MeetState } from '../rootReducer';

export const NETWORK_DOWNLINK_DROPS_IN_APPLY_ORDER = ['incomingVideoQuality', 'spotlightQuality'] as const;
export const NETWORK_UPLINK_DROPS_IN_APPLY_ORDER = ['publishedHighLayer'] as const;

export type NetworkDownlinkDrop = (typeof NETWORK_DOWNLINK_DROPS_IN_APPLY_ORDER)[number];
export type NetworkUplinkDrop = (typeof NETWORK_UPLINK_DROPS_IN_APPLY_ORDER)[number];

export interface NetworkLoadState {
    downlinkDropCount: number;
    uplinkDropCount: number;
    isDownlinkLossy: boolean;
}

export const initialState: NetworkLoadState = {
    downlinkDropCount: 0,
    uplinkDropCount: 0,
    isDownlinkLossy: false,
};

const clamp = (value: number, max: number) => Math.min(Math.max(value, 0), max);

const slice = createSlice({
    name: 'networkLoad',
    initialState,
    reducers: {
        setNetworkDownlinkDropCount: (state, action: PayloadAction<number>) => {
            state.downlinkDropCount = clamp(action.payload, NETWORK_DOWNLINK_DROPS_IN_APPLY_ORDER.length);
        },
        setNetworkUplinkDropCount: (state, action: PayloadAction<number>) => {
            state.uplinkDropCount = clamp(action.payload, NETWORK_UPLINK_DROPS_IN_APPLY_ORDER.length);
        },
        setIsNetworkDownlinkLossy: (state, action: PayloadAction<boolean>) => {
            state.isDownlinkLossy = action.payload;
        },
        resetNetworkLoad: () => initialState,
    },
});

export const selectNetworkDownlinkDropCount = (state: MeetState) => state.networkLoad.downlinkDropCount;
export const selectNetworkUplinkDropCount = (state: MeetState) => state.networkLoad.uplinkDropCount;
export const selectIsNetworkDownlinkLossy = (state: MeetState) => state.networkLoad.isDownlinkLossy;
export const selectIsNetworkDownlinkDropActive = (state: MeetState, drop: NetworkDownlinkDrop) =>
    state.networkLoad.downlinkDropCount > NETWORK_DOWNLINK_DROPS_IN_APPLY_ORDER.indexOf(drop);
export const selectIsNetworkUplinkDropActive = (state: MeetState, drop: NetworkUplinkDrop) =>
    state.networkLoad.uplinkDropCount > NETWORK_UPLINK_DROPS_IN_APPLY_ORDER.indexOf(drop);

export const { setNetworkDownlinkDropCount, setNetworkUplinkDropCount, setIsNetworkDownlinkLossy, resetNetworkLoad } =
    slice.actions;

export const networkLoadReducer = { networkLoad: slice.reducer };
