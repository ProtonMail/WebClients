import { ConnectionStateInfo } from '@proton-meet/proton-meet-core';

import type { ReportMeetError } from '@proton/meet/hooks/useMeetErrorReporting';
import { selectMlsGroupState } from '@proton/meet/store/slices/currentMeeting';
import type { MeetStore } from '@proton/meet/store/store';
import { SECOND } from '@proton/shared/lib/constants';
import type { useGetFlag } from '@proton/unleash/useGetFlag';

import type { MeetCoreClient } from '../wasm/MeetCoreClient';
import { MeetCoreRestartedError } from '../wasm/meetCoreStallRecovery';

export const MLS_CHECK_INTERVAL_MS = 5 * SECOND;
export const WEBSOCKET_STATE_CHECK_INTERVAL_MS = 2 * SECOND;
export const EPOCH_HEALTH_LOG_INTERVAL_MS = 30 * SECOND;

interface ConnectionHealthCheckDependencies {
    meetCoreClient: MeetCoreClient;
    store: Pick<MeetStore, 'getState'>;
    getFlag: ReturnType<typeof useGetFlag>;
    reportMeetError: ReportMeetError;
    onMlsOutOfDate: () => void;
    onWebsocketReconnectingChanged: (isReconnecting: boolean) => void;
}

type Check = (signal: AbortSignal) => Promise<void>;

export class ConnectionHealthCheck {
    private run: AbortController | null = null;

    private lastPolledIsWebsocketReconnecting = false;

    constructor(private readonly dependencies: ConnectionHealthCheckDependencies) {}

    start = () => {
        this.stop();
        const run = new AbortController();
        this.run = run;

        this.repeat(this.checkMlsIsUpToDate, MLS_CHECK_INTERVAL_MS, run.signal);
        if (this.dependencies.getFlag('MeetShowReconnectionBannerIfServerConnectionLost')) {
            this.repeat(this.checkWebsocketState, WEBSOCKET_STATE_CHECK_INTERVAL_MS, run.signal);
        }
        this.repeat(this.logEpochHealth, EPOCH_HEALTH_LOG_INTERVAL_MS, run.signal);
    };

    stop = () => {
        if (!this.run) {
            return;
        }
        this.run.abort();
        this.run = null;
        this.lastPolledIsWebsocketReconnecting = false;
        this.dependencies.onWebsocketReconnectingChanged(false);
    };

    private repeat = (check: Check, intervalMs: number, signal: AbortSignal) => {
        let timeout: ReturnType<typeof setTimeout>;
        const scheduleNextCheck = () => {
            timeout = setTimeout(async () => {
                await check(signal);
                if (!signal.aborted) {
                    scheduleNextCheck();
                }
            }, intervalMs);
        };
        signal.addEventListener('abort', () => clearTimeout(timeout));
        scheduleNextCheck();
    };

    private checkMlsIsUpToDate: Check = async (signal) => {
        const { meetCoreClient, reportMeetError, onMlsOutOfDate } = this.dependencies;
        try {
            const isMlsUpToDate = await meetCoreClient.isMlsUpToDate();
            if (!isMlsUpToDate && !signal.aborted) {
                onMlsOutOfDate();
            }
        } catch (error) {
            if (!signal.aborted) {
                reportMeetError('Failed to get connection status', error);
            }
        }
    };

    private checkWebsocketState: Check = async (signal) => {
        const { meetCoreClient, reportMeetError, onWebsocketReconnectingChanged } = this.dependencies;
        try {
            const isWebsocketReconnecting = (await meetCoreClient.getWsState()) !== ConnectionStateInfo.Connected;
            if (!signal.aborted && isWebsocketReconnecting !== this.lastPolledIsWebsocketReconnecting) {
                this.lastPolledIsWebsocketReconnecting = isWebsocketReconnecting;
                onWebsocketReconnectingChanged(isWebsocketReconnecting);
            }
        } catch (error) {
            if (!signal.aborted && !(error instanceof MeetCoreRestartedError)) {
                reportMeetError('Failed to get websocket state', error);
            }
        }
    };

    private logEpochHealth: Check = async (signal) => {
        const { meetCoreClient, store, reportMeetError } = this.dependencies;
        const mlsGroupState = selectMlsGroupState(store.getState());
        if (!mlsGroupState?.displayCode) {
            return;
        }
        try {
            await meetCoreClient.logUserEpochHealth(Number(mlsGroupState.epoch), mlsGroupState.displayCode);
        } catch (error) {
            if (!signal.aborted) {
                reportMeetError('Failed to log user epoch health', error);
            }
        }
    };
}
