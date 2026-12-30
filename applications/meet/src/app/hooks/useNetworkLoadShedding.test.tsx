import { type ReactNode, createElement } from 'react';
import { Provider } from 'react-redux';

import { configureStore } from '@reduxjs/toolkit';
import { act, renderHook } from '@testing-library/react';
import { ConnectionState } from 'livekit-client';

import { networkLoadReducer } from '@proton/meet/store/slices/networkLoadSlice';
import { ProtonStoreContext } from '@proton/react-redux-store/ProtonStoreContext';

import type { LoadLevel } from '../utils/loadShedding/loadStepper';
import type * as NetworkLoadSignals from '../utils/networkLoad/networkLoadSignals';
import { DOWNLINK_TIMINGS, UPLINK_TIMINGS } from '../utils/networkLoad/networkLoadSignals';
import { NETWORK_LOAD_TICK_MS as TICK_MS, useNetworkLoadShedding } from './useNetworkLoadShedding';

const mocks = vi.hoisted(() => ({
    isEnabled: true,
    downlinkLevel: 'critical' as LoadLevel,
    uplinkLevel: 'relieved' as LoadLevel,
    room: { state: 'connected' as ConnectionState, localParticipant: {} },
}));

vi.mock('@livekit/components-react', () => ({ useRoomContext: () => mocks.room }));

vi.mock('@proton/unleash/useFlag', () => ({
    useFlag: (name: string) => name === 'MeetNetworkLoadShedding' && mocks.isEnabled,
}));

// Like the real signals, level() reports what the last refresh() read once its stats resolved
const createSignal = (read: () => LoadLevel) => {
    let level: LoadLevel = 'serious';
    return {
        level: () => level,
        refresh: async () => {
            await Promise.resolve();
            level = read();
        },
    };
};

vi.mock('../utils/networkLoad/networkLoadSignals', async (importOriginal) => ({
    ...(await importOriginal<typeof NetworkLoadSignals>()),
    createDownlinkLossSignal: () => createSignal(() => mocks.downlinkLevel),
    createUplinkBandwidthSignal: () => createSignal(() => mocks.uplinkLevel),
}));

const renderNetworkLoadShedding = () => {
    const store = configureStore({ reducer: { ...networkLoadReducer } });
    const wrapper = ({ children }: { children: ReactNode }) =>
        createElement(Provider, { context: ProtonStoreContext, store, children });
    const { rerender } = renderHook(() => useNetworkLoadShedding(), { wrapper });
    return {
        downlink: () => store.getState().networkLoad.downlinkDropCount,
        isDownlinkLossy: () => store.getState().networkLoad.isDownlinkLossy,
        uplink: () => store.getState().networkLoad.uplinkDropCount,
        rerender,
    };
};

const advance = (durationMs: number) => act(() => vi.advanceTimersByTimeAsync(durationMs));

describe('useNetworkLoadShedding', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        mocks.isEnabled = true;
        mocks.downlinkLevel = 'critical';
        mocks.uplinkLevel = 'relieved';
        mocks.room.state = ConnectionState.Connected;
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('should apply the downlink drops one after the other on sustained loss', async () => {
        const { downlink } = renderNetworkLoadShedding();

        await advance(DOWNLINK_TIMINGS.firstDropAfterMs);
        expect(downlink()).toBe(0);

        await advance(TICK_MS);
        expect(downlink()).toBe(1);

        await advance(DOWNLINK_TIMINGS.dropAfterMs);
        expect(downlink()).toBe(2);
    });

    it('should step on the loss the same tick measured', async () => {
        mocks.downlinkLevel = 'relieved';
        const { downlink } = renderNetworkLoadShedding();
        await advance(TICK_MS);

        mocks.downlinkLevel = 'critical';
        await advance(DOWNLINK_TIMINGS.firstDropAfterMs + TICK_MS);

        expect(downlink()).toBe(1);
    });

    it('should revert the downlink drops once the loss is gone for long enough', async () => {
        const { downlink } = renderNetworkLoadShedding();
        await advance(DOWNLINK_TIMINGS.firstDropAfterMs + TICK_MS);

        mocks.downlinkLevel = 'relieved';
        await advance(DOWNLINK_TIMINGS.revertAfterMs);
        expect(downlink()).toBe(1);

        await advance(TICK_MS);
        expect(downlink()).toBe(0);
    });

    it('should step the uplink apart from the downlink', async () => {
        mocks.downlinkLevel = 'relieved';
        mocks.uplinkLevel = 'critical';
        const { downlink, uplink } = renderNetworkLoadShedding();

        await advance(UPLINK_TIMINGS.firstDropAfterMs + TICK_MS);

        expect(uplink()).toBe(1);
        expect(downlink()).toBe(0);
    });

    it('should not shed load while reconnecting', async () => {
        mocks.room.state = ConnectionState.Reconnecting;
        const { downlink } = renderNetworkLoadShedding();

        await advance(60_000);

        expect(downlink()).toBe(0);
    });

    it('should clear every drop when MeetNetworkLoadShedding is turned off', async () => {
        const { downlink, rerender } = renderNetworkLoadShedding();
        await advance(DOWNLINK_TIMINGS.firstDropAfterMs + TICK_MS);
        expect(downlink()).toBe(1);

        mocks.isEnabled = false;
        rerender();

        expect(downlink()).toBe(0);
    });

    it('should mark the downlink lossy only while the loss is critical, even with a drop still held', async () => {
        const { downlink, isDownlinkLossy } = renderNetworkLoadShedding();
        await advance(DOWNLINK_TIMINGS.firstDropAfterMs + TICK_MS);
        expect(downlink()).toBe(1);
        expect(isDownlinkLossy()).toBe(true);

        mocks.downlinkLevel = 'serious';
        await advance(TICK_MS);

        expect(isDownlinkLossy()).toBe(false);
        expect(downlink()).toBe(1);
    });

    it('should wait twice as long to revert the uplink drop after it dropped again soon after a revert', async () => {
        mocks.downlinkLevel = 'relieved';
        mocks.uplinkLevel = 'critical';
        const { uplink } = renderNetworkLoadShedding();
        await advance(UPLINK_TIMINGS.firstDropAfterMs + 2 * TICK_MS);
        expect(uplink()).toBe(1);

        mocks.uplinkLevel = 'relieved';
        await advance(UPLINK_TIMINGS.revertAfterMs + 2 * TICK_MS);
        expect(uplink()).toBe(0);

        mocks.uplinkLevel = 'critical';
        await advance(UPLINK_TIMINGS.firstDropAfterMs + 2 * TICK_MS);
        expect(uplink()).toBe(1);

        mocks.uplinkLevel = 'relieved';
        await advance(UPLINK_TIMINGS.revertAfterMs + 2 * TICK_MS);
        expect(uplink(), 'still dropped after the base delay').toBe(1);

        await advance(UPLINK_TIMINGS.revertAfterMs);
        expect(uplink()).toBe(0);
    });
});
