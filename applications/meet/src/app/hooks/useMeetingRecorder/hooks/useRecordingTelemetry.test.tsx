import type { ReactNode } from 'react';
import { Provider } from 'react-redux';

import { configureStore } from '@reduxjs/toolkit';
import { renderHook } from '@testing-library/react';

import {
    initialState as participantsInitialState,
    participantsReducer,
} from '@proton/meet/store/slices/participants/participantsSlice';
import {
    initialState as recordingStatusInitialState,
    recordingStatusReducer,
} from '@proton/meet/store/slices/recordingStatusSlice';
import { ProtonStoreContext } from '@proton/react-redux-store/ProtonStoreContext';

import { logRecordingStats } from '../../telemetry/meetingTelemetry';
import { useRecordingTelemetry } from './useRecordingTelemetry';

vi.mock('@livekit/components-react', () => ({ useRoomContext: () => ({ name: 'ABCDE12345' }) }));
vi.mock('../../telemetry/meetingTelemetry', () => ({ logRecordingStats: vi.fn() }));

const createWrapper = () => {
    const store = configureStore({
        reducer: { ...participantsReducer, ...recordingStatusReducer },
        preloadedState: {
            participants: { ...participantsInitialState, localParticipantIdentity: 'local-identity' },
            recordingStatus: { ...recordingStatusInitialState, localRecordingTime: 754 },
        },
    });
    return function Wrapper({ children }: { children: ReactNode }) {
        return (
            <Provider context={ProtonStoreContext} store={store}>
                {children}
            </Provider>
        );
    };
};

describe('useRecordingTelemetry', () => {
    it('sends a recording that failed to stop, with its id, no size, why it stopped and the error', () => {
        const { result } = renderHook(() => useRecordingTelemetry({ mimeType: 'video/mp4', extension: 'mp4' }), {
            wrapper: createWrapper(),
        });

        result.current.sendTelemetryRecordingStats({
            outcome: 'failed',
            stopReason: 'user',
            stopTelemetry: {
                recordingId: '6f1c2a9e-4b7d-4e2a-9c3f-1d8e5b0a7c42',
                recordingBackend: 'webcodecs',
                recordingBytesBeforeStop: 28,
                recordingBytesFlushedAtStop: 0,
                recordingStallCount: 1,
                recordingStallTotalMs: 951543,
                recordingStallLongestMs: 951543,
                recordingLongestStallCause: 'encoder-or-muxer',
            },
            failureName: 'TimeoutError',
        });

        expect(logRecordingStats).toHaveBeenCalledWith(
            expect.objectContaining({
                recordingId: '6f1c2a9e-4b7d-4e2a-9c3f-1d8e5b0a7c42',
                meetingLinkName: 'ABCDE12345',
                identity: 'local-identity',
                recordingDuration: 754,
                recordingSize: 0,
                recordingOutcome: 'failed',
                recordingStopReason: 'user',
                recordingFailureName: 'TimeoutError',
                recordingStallLongestMs: 951543,
            })
        );
    });
});
