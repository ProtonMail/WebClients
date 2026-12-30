import { useEffect } from 'react';

import { useRoomContext } from '@livekit/components-react';
import { ConnectionState } from 'livekit-client';

import { useMeetDispatch, useMeetStore } from '@proton/meet/store/hooks';
import {
    NETWORK_DOWNLINK_DROPS_IN_APPLY_ORDER,
    NETWORK_UPLINK_DROPS_IN_APPLY_ORDER,
    resetNetworkLoad,
    selectNetworkDownlinkDropCount,
    selectIsNetworkDownlinkLossy,
    selectNetworkUplinkDropCount,
    setIsNetworkDownlinkLossy,
    setNetworkDownlinkDropCount,
    setNetworkUplinkDropCount,
} from '@proton/meet/store/slices/networkLoadSlice';
import { meetingLogger } from '@proton/meet/utils/meetingLogger';
import { useFlag } from '@proton/unleash/useFlag';

import type { LoadStepperState } from '../utils/loadShedding/loadStepper';
import { createLoadStepperState, pauseLoadStepper, stepLoad } from '../utils/loadShedding/loadStepper';
import {
    DOWNLINK_TIMINGS,
    UPLINK_TIMINGS,
    createDownlinkLossSignal,
    createUplinkBandwidthSignal,
} from '../utils/networkLoad/networkLoadSignals';
import { createUplinkRevertBackoff, stepUplinkRevertBackoff } from '../utils/networkLoad/uplinkRevertBackoff';

export const NETWORK_LOAD_TICK_MS = 5000;

export const useNetworkLoadShedding = () => {
    const room = useRoomContext();
    const dispatch = useMeetDispatch();
    const store = useMeetStore();
    const isEnabled = useFlag('MeetNetworkLoadShedding');

    useEffect(() => {
        if (!isEnabled) {
            dispatch(resetNetworkLoad());
            return;
        }

        const downlinkLoss = createDownlinkLossSignal(room);
        const uplinkBandwidth = createUplinkBandwidthSignal(room.localParticipant);
        let downlink: LoadStepperState | null = null;
        let uplink: LoadStepperState | null = null;
        let uplinkBackoff = createUplinkRevertBackoff();
        let isStopped = false;

        const tick = async () => {
            if (room.state === ConnectionState.Reconnecting || room.state === ConnectionState.SignalReconnecting) {
                const now = Date.now();
                downlink = downlink && pauseLoadStepper(downlink, now);
                uplink = uplink && pauseLoadStepper(uplink, now);
                return;
            }
            if (room.state !== ConnectionState.Connected) {
                downlink = null;
                uplink = null;
                return;
            }
            await Promise.all([downlinkLoss.refresh(), uplinkBandwidth.refresh()]);
            if (isStopped) {
                return;
            }

            const now = Date.now();
            const state = store.getState();

            const isDownlinkLossy = downlinkLoss.level() === 'critical';
            if (isDownlinkLossy !== selectIsNetworkDownlinkLossy(state)) {
                dispatch(setIsNetworkDownlinkLossy(isDownlinkLossy));
            }

            const previousDownlink = downlink ?? createLoadStepperState(now, selectNetworkDownlinkDropCount(state));
            downlink = stepLoad(previousDownlink, {
                level: downlinkLoss.level(),
                now,
                maxDrops: NETWORK_DOWNLINK_DROPS_IN_APPLY_ORDER.length,
                timings: DOWNLINK_TIMINGS,
            });
            if (downlink.dropCount !== previousDownlink.dropCount) {
                meetingLogger.info(`[network-load] downlink drops=${downlink.dropCount}`);
                dispatch(setNetworkDownlinkDropCount(downlink.dropCount));
            }

            const previousUplink = uplink ?? createLoadStepperState(now, selectNetworkUplinkDropCount(state));
            uplink = stepLoad(previousUplink, {
                level: uplinkBandwidth.level(),
                now,
                maxDrops: NETWORK_UPLINK_DROPS_IN_APPLY_ORDER.length,
                timings: { ...UPLINK_TIMINGS, revertAfterMs: uplinkBackoff.revertAfterMs },
            });
            const previousRevertAfterMs = uplinkBackoff.revertAfterMs;
            uplinkBackoff = stepUplinkRevertBackoff(uplinkBackoff, {
                previousDropCount: previousUplink.dropCount,
                dropCount: uplink.dropCount,
                now,
            });
            if (uplink.dropCount !== previousUplink.dropCount) {
                meetingLogger.info(
                    `[network-load] uplink drops=${uplink.dropCount}, revert after ${uplinkBackoff.revertAfterMs / 1000} s`
                );
                dispatch(setNetworkUplinkDropCount(uplink.dropCount));
            } else if (uplinkBackoff.revertAfterMs !== previousRevertAfterMs) {
                meetingLogger.info(`[network-load] uplink revert after ${uplinkBackoff.revertAfterMs / 1000} s`);
            }
        };
        const interval = setInterval(() => {
            void tick();
        }, NETWORK_LOAD_TICK_MS);

        return () => {
            isStopped = true;
            clearInterval(interval);
        };
    }, [room, dispatch, store, isEnabled]);
};
