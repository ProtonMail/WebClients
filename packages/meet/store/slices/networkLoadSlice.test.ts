import { configureStore } from '@reduxjs/toolkit';
import { describe, expect, it } from 'vitest';

import type { MeetState } from '../rootReducer';
import {
    NETWORK_DOWNLINK_DROPS_IN_APPLY_ORDER,
    NETWORK_UPLINK_DROPS_IN_APPLY_ORDER,
    networkLoadReducer,
    resetNetworkLoad,
    selectIsNetworkDownlinkDropActive,
    selectIsNetworkUplinkDropActive,
    selectNetworkDownlinkDropCount,
    selectIsNetworkDownlinkLossy,
    selectNetworkUplinkDropCount,
    setIsNetworkDownlinkLossy,
    setNetworkDownlinkDropCount,
    setNetworkUplinkDropCount,
} from './networkLoadSlice';

const createStore = () => {
    const store = configureStore({ reducer: { ...networkLoadReducer } });
    const getState = () => store.getState() as MeetState;

    return {
        dispatch: store.dispatch,
        getDownlinkDropCount: () => selectNetworkDownlinkDropCount(getState()),
        getUplinkDropCount: () => selectNetworkUplinkDropCount(getState()),
        getActiveDownlinkDrops: () =>
            NETWORK_DOWNLINK_DROPS_IN_APPLY_ORDER.filter((drop) => selectIsNetworkDownlinkDropActive(getState(), drop)),
        getActiveUplinkDrops: () =>
            NETWORK_UPLINK_DROPS_IN_APPLY_ORDER.filter((drop) => selectIsNetworkUplinkDropActive(getState(), drop)),
    };
};

describe('networkLoadSlice', () => {
    it('should start with no drop active', () => {
        const { getActiveDownlinkDrops, getActiveUplinkDrops } = createStore();

        expect(getActiveDownlinkDrops()).toEqual([]);
        expect(getActiveUplinkDrops()).toEqual([]);
    });

    it('should activate the downlink drops in order', () => {
        const { dispatch, getActiveDownlinkDrops } = createStore();

        dispatch(setNetworkDownlinkDropCount(1));
        expect(getActiveDownlinkDrops()).toEqual(['incomingVideoQuality']);

        dispatch(setNetworkDownlinkDropCount(2));
        expect(getActiveDownlinkDrops()).toEqual(['incomingVideoQuality', 'spotlightQuality']);
    });

    it('should keep the uplink and downlink counts apart', () => {
        const { dispatch, getActiveDownlinkDrops, getActiveUplinkDrops } = createStore();

        dispatch(setNetworkUplinkDropCount(1));

        expect(getActiveUplinkDrops()).toEqual(['publishedHighLayer']);
        expect(getActiveDownlinkDrops()).toEqual([]);
    });

    it('should clamp the counts to the number of drops', () => {
        const { dispatch, getDownlinkDropCount, getUplinkDropCount } = createStore();

        dispatch(setNetworkDownlinkDropCount(10));
        dispatch(setNetworkUplinkDropCount(10));
        expect(getDownlinkDropCount()).toBe(NETWORK_DOWNLINK_DROPS_IN_APPLY_ORDER.length);
        expect(getUplinkDropCount()).toBe(NETWORK_UPLINK_DROPS_IN_APPLY_ORDER.length);

        dispatch(setNetworkDownlinkDropCount(-1));
        expect(getDownlinkDropCount()).toBe(0);
    });

    it('should clear every drop on reset', () => {
        const { dispatch, getDownlinkDropCount, getUplinkDropCount } = createStore();

        dispatch(setNetworkDownlinkDropCount(2));
        dispatch(setNetworkUplinkDropCount(1));
        dispatch(resetNetworkLoad());

        expect(getDownlinkDropCount()).toBe(0);
        expect(getUplinkDropCount()).toBe(0);
    });

    it('should keep whether the downlink is lossy apart from the drops, and clear it on reset', () => {
        const store = configureStore({ reducer: { ...networkLoadReducer } });
        const isLossy = () => selectIsNetworkDownlinkLossy(store.getState() as MeetState);
        expect(isLossy()).toBe(false);

        store.dispatch(setIsNetworkDownlinkLossy(true));
        expect(isLossy()).toBe(true);

        store.dispatch(resetNetworkLoad());
        expect(isLossy()).toBe(false);
    });
});
