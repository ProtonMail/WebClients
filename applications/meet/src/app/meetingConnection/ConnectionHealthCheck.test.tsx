import { ConnectionStateInfo, MeetCoreErrorEnum } from '@proton-meet/proton-meet-core';
import { configureStore } from '@reduxjs/toolkit';

import type { MeetState } from '@proton/meet/store/rootReducer';
import { currentMeetingReducer, setMlsGroupState } from '@proton/meet/store/slices/currentMeeting';

import { type MeetCoreClientMock, createMeetCoreClientMock } from '../wasm/__mocks__/MeetCoreClient.mock';
import {
    ConnectionHealthCheck,
    EPOCH_HEALTH_LOG_INTERVAL_MS,
    MLS_CHECK_INTERVAL_MS,
    WEBSOCKET_STATE_CHECK_INTERVAL_MS,
} from './ConnectionHealthCheck';

const createDeferred = <T,>() => {
    let resolve!: (value: T) => void;
    let reject!: (error: unknown) => void;
    const promise = new Promise<T>((onResolve, onReject) => {
        resolve = onResolve;
        reject = onReject;
    });
    return { promise, resolve, reject };
};

describe('ConnectionHealthCheck', () => {
    let meetCoreClient: MeetCoreClientMock;
    let store: ReturnType<typeof createStore>;
    let isWebsocketStateCheckEnabled: boolean;
    const reportMeetError = vi.fn();
    const onMlsOutOfDate = vi.fn();
    const onWebsocketReconnectingChanged = vi.fn();

    const createStore = () => configureStore({ reducer: { ...currentMeetingReducer } });

    const createHealthCheck = () =>
        new ConnectionHealthCheck({
            meetCoreClient,
            store: { getState: () => store.getState() as MeetState },
            getFlag: (flag) =>
                flag === 'MeetShowReconnectionBannerIfServerConnectionLost' && isWebsocketStateCheckEnabled,
            reportMeetError,
            onMlsOutOfDate,
            onWebsocketReconnectingChanged,
        });

    beforeEach(() => {
        vi.clearAllMocks();
        vi.useFakeTimers();
        isWebsocketStateCheckEnabled = true;
        store = createStore();
        meetCoreClient = createMeetCoreClientMock({
            isMlsUpToDate: vi.fn().mockResolvedValue(true),
            getWsState: vi.fn().mockResolvedValue(ConnectionStateInfo.Connected),
        });
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('calls meet-core only once started', async () => {
        const healthCheck = createHealthCheck();
        store.dispatch(setMlsGroupState({ displayCode: 'display-code', epoch: 3, memberCount: 2 }));

        await vi.advanceTimersByTimeAsync(EPOCH_HEALTH_LOG_INTERVAL_MS);
        expect(meetCoreClient.isMlsUpToDate).not.toHaveBeenCalled();
        expect(meetCoreClient.getWsState).not.toHaveBeenCalled();
        expect(meetCoreClient.logUserEpochHealth).not.toHaveBeenCalled();

        healthCheck.start();
        await vi.advanceTimersByTimeAsync(EPOCH_HEALTH_LOG_INTERVAL_MS);
        expect(meetCoreClient.isMlsUpToDate).toHaveBeenCalled();
        expect(meetCoreClient.getWsState).toHaveBeenCalled();
        expect(meetCoreClient.logUserEpochHealth).toHaveBeenCalled();
    });

    it('asks meet-core every 5 s whether MLS is up to date', async () => {
        createHealthCheck().start();

        await vi.advanceTimersByTimeAsync(MLS_CHECK_INTERVAL_MS - 1);
        expect(meetCoreClient.isMlsUpToDate).not.toHaveBeenCalled();

        await vi.advanceTimersByTimeAsync(1);
        expect(meetCoreClient.isMlsUpToDate).toHaveBeenCalledTimes(1);

        await vi.advanceTimersByTimeAsync(MLS_CHECK_INTERVAL_MS);
        expect(meetCoreClient.isMlsUpToDate).toHaveBeenCalledTimes(2);
        expect(onMlsOutOfDate).not.toHaveBeenCalled();
    });

    it('reports MLS out of date when meet-core says so', async () => {
        meetCoreClient.isMlsUpToDate.mockResolvedValue(false);
        createHealthCheck().start();

        await vi.advanceTimersByTimeAsync(MLS_CHECK_INTERVAL_MS);

        expect(onMlsOutOfDate).toHaveBeenCalledTimes(1);
    });

    it('reports a failed MLS check', async () => {
        const error = new Error('core failed');
        meetCoreClient.isMlsUpToDate.mockRejectedValue(error);
        createHealthCheck().start();

        await vi.advanceTimersByTimeAsync(MLS_CHECK_INTERVAL_MS);

        expect(reportMeetError).toHaveBeenCalledWith('Failed to get connection status', error);
    });

    describe('stopped while meet-core is answering whether MLS is up to date', () => {
        const stopDuringMlsCheck = async () => {
            const answer = createDeferred<boolean>();
            meetCoreClient.isMlsUpToDate.mockReturnValueOnce(answer.promise);
            const healthCheck = createHealthCheck();
            healthCheck.start();
            await vi.advanceTimersByTimeAsync(MLS_CHECK_INTERVAL_MS);
            healthCheck.stop();
            return answer;
        };

        it('ignores an out of date answer and polls no more', async () => {
            const answer = await stopDuringMlsCheck();

            answer.resolve(false);
            await vi.advanceTimersByTimeAsync(MLS_CHECK_INTERVAL_MS * 3);

            expect(onMlsOutOfDate).not.toHaveBeenCalled();
            expect(reportMeetError).not.toHaveBeenCalled();
            expect(meetCoreClient.isMlsUpToDate).toHaveBeenCalledTimes(1);
        });

        it('ignores the error of the meet-core it left and polls no more', async () => {
            const answer = await stopDuringMlsCheck();

            answer.reject(MeetCoreErrorEnum.MlsProtocolError);
            await vi.advanceTimersByTimeAsync(MLS_CHECK_INTERVAL_MS * 3);

            expect(onMlsOutOfDate).not.toHaveBeenCalled();
            expect(reportMeetError).not.toHaveBeenCalled();
            expect(meetCoreClient.isMlsUpToDate).toHaveBeenCalledTimes(1);
        });
    });

    it('a start after a stop ignores the answer the stopped run was waiting for', async () => {
        const staleAnswer = createDeferred<boolean>();
        meetCoreClient.isMlsUpToDate.mockReturnValueOnce(staleAnswer.promise);
        const healthCheck = createHealthCheck();
        healthCheck.start();
        await vi.advanceTimersByTimeAsync(MLS_CHECK_INTERVAL_MS);

        healthCheck.stop();
        healthCheck.start();
        staleAnswer.resolve(false);
        await vi.advanceTimersByTimeAsync(MLS_CHECK_INTERVAL_MS);

        expect(onMlsOutOfDate).not.toHaveBeenCalled();
        expect(meetCoreClient.isMlsUpToDate).toHaveBeenCalledTimes(2);
    });

    it('reports the websocket state only when it changes', async () => {
        createHealthCheck().start();

        await vi.advanceTimersByTimeAsync(WEBSOCKET_STATE_CHECK_INTERVAL_MS);
        expect(onWebsocketReconnectingChanged).not.toHaveBeenCalled();

        meetCoreClient.getWsState.mockResolvedValue(ConnectionStateInfo.Reconnecting);
        await vi.advanceTimersByTimeAsync(WEBSOCKET_STATE_CHECK_INTERVAL_MS * 2);
        expect(onWebsocketReconnectingChanged.mock.calls).toEqual([[true]]);

        meetCoreClient.getWsState.mockResolvedValue(ConnectionStateInfo.Connected);
        await vi.advanceTimersByTimeAsync(WEBSOCKET_STATE_CHECK_INTERVAL_MS);
        expect(onWebsocketReconnectingChanged.mock.calls).toEqual([[true], [false]]);
    });

    it('does not read the websocket state while the reconnection banner flag is off', async () => {
        isWebsocketStateCheckEnabled = false;
        meetCoreClient.getWsState.mockResolvedValue(ConnectionStateInfo.Reconnecting);
        createHealthCheck().start();

        await vi.advanceTimersByTimeAsync(WEBSOCKET_STATE_CHECK_INTERVAL_MS * 3);

        expect(meetCoreClient.getWsState).not.toHaveBeenCalled();
        expect(onWebsocketReconnectingChanged).not.toHaveBeenCalled();
    });

    it('reports not reconnecting once stopped', async () => {
        meetCoreClient.getWsState.mockResolvedValue(ConnectionStateInfo.Reconnecting);
        const healthCheck = createHealthCheck();
        healthCheck.start();
        await vi.advanceTimersByTimeAsync(WEBSOCKET_STATE_CHECK_INTERVAL_MS);

        healthCheck.stop();

        expect(onWebsocketReconnectingChanged.mock.calls).toEqual([[true], [false]]);
    });

    it('logs the epoch health of the group in the store every 30 s', async () => {
        store.dispatch(setMlsGroupState({ displayCode: 'display-code', epoch: 3, memberCount: 2 }));
        createHealthCheck().start();

        await vi.advanceTimersByTimeAsync(EPOCH_HEALTH_LOG_INTERVAL_MS);

        expect(meetCoreClient.logUserEpochHealth).toHaveBeenCalledTimes(1);
        expect(meetCoreClient.logUserEpochHealth).toHaveBeenCalledWith(3, 'display-code');
    });

    it('skips the epoch health log while the group state is unknown', async () => {
        createHealthCheck().start();

        await vi.advanceTimersByTimeAsync(EPOCH_HEALTH_LOG_INTERVAL_MS);

        expect(meetCoreClient.logUserEpochHealth).not.toHaveBeenCalled();
    });
});
