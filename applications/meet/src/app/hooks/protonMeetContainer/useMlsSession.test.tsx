import { MeetCoreErrorEnum, MlsSyncStateInfo } from '@proton-meet/proton-meet-core';
import { act, renderHook } from '@testing-library/react';

import type { MeetState } from '@proton/meet/store/rootReducer';
import { STT_AGENT_PREFIX } from '@proton/meet/utils/agents';
import { useFlag } from '@proton/unleash/useFlag';

import { useMeetCoreClient } from '../../contexts/MeetCoreClientContext';
import { subscribeToGroupKey } from '../../utils/groupKeyChanges';
import {
    setupAgentLeftEvent,
    setupAgentPendingEvent,
    setupWasmDependencies,
    startGroupKeyPolling,
} from '../../utils/wasmUtils';
import type { MeetCoreClient } from '../../wasm/MeetCoreClient';
import { useLiveCaptionsFeatureEnabled } from '../captions/useLiveCaptionsFeatureEnabled';
import { ADMISSION_SETTLE_MS, RECONCILE_DELAY_MS, useMlsSession } from './useMlsSession';

const reportMeetError = vi.fn();

const state = vi.hoisted(() => ({ agentIdentities: [] as string[] }));

vi.mock('@proton/components/hooks/useAuthentication', () => ({
    default: () => ({ hasSession: () => true, getUID: () => 'session-uid' }),
}));

vi.mock('@proton/meet/hooks/useMeetErrorReporting', () => ({
    useMeetErrorReporting: () => ({ reportMeetError }),
}));

vi.mock('@proton/meet/store/hooks', () => ({
    useMeetDispatch: () => vi.fn(),
    // Runs the real selector against a minimal state, rather than stubbing its result.
    useMeetSelector: (selector: (state: MeetState) => unknown) =>
        selector({ agentParticipants: { agentIdentities: state.agentIdentities } } as unknown as MeetState),
}));

vi.mock('../../contexts/MeetCoreClientContext', () => ({
    useMeetCoreClient: vi.fn(),
}));

vi.mock('../captions/useLiveCaptionsFeatureEnabled', () => ({
    useLiveCaptionsFeatureEnabled: vi.fn(),
}));

vi.mock('../../utils/wasmUtils', () => ({
    setupAgentPendingEvent: vi.fn(),
    setupAgentLeftEvent: vi.fn(),
    setupLiveKitAdminChangeEvent: vi.fn(),
    setupWasmDependencies: vi.fn(),
    startGroupKeyPolling: vi.fn(),
}));

const notifyError = vi.fn();

vi.mock('../useNotifyError', () => ({
    useNotifyError: () => notifyError,
}));

vi.mock('@proton/unleash/useFlag', () => ({
    useFlag: vi.fn(),
}));

const MEETING_LINK_NAME = 'meeting-link';
const MEETING_PASSWORD = 'meeting-password';
const AGENT_DEVICE_ID = 'agent-device-1';

const onSyncFailed = vi.fn();

const createMeetCoreClient = () => ({
    joinMeeting: vi.fn().mockResolvedValue(undefined),
    setMlsGroupUpdateHandler: vi.fn().mockResolvedValue(undefined),
    setLiveKitAdminChangeHandler: vi.fn().mockResolvedValue(undefined),
    setMlsSyncStateUpdateHandler: vi.fn().mockResolvedValue(undefined),
    setAgentPendingHandler: vi.fn().mockResolvedValue(undefined),
    setAgentLeftHandler: vi.fn().mockResolvedValue(undefined),
    listPendingAgents: vi.fn().mockResolvedValue([]),
    admitAgent: vi.fn().mockResolvedValue(undefined),
    getGroupKey: vi.fn().mockResolvedValue({ key: 'group-key', epoch: 1n }),
    getGroupDisplayCode: vi.fn().mockResolvedValue({ full_code: 'display-code' }),
});

let meetCoreClient: ReturnType<typeof createMeetCoreClient>;

const createParams = () => ({
    getGroupKeyInfo: vi.fn().mockResolvedValue({ key: 'group-key', epoch: 1n }),
    onNewGroupKeyInfo: vi.fn().mockResolvedValue(undefined),
    updateAdminParticipant: vi.fn().mockResolvedValue(undefined),
    currentKeyRef: { current: null },
    refreshMlsGroupState: vi.fn().mockResolvedValue(undefined),
});

// The wasm side announces a pending agent through this callback.
const notifyAgentPending = async (deviceId: string) => {
    const [{ onAgentPending }] = vi.mocked(setupAgentPendingEvent).mock.calls[0];
    await act(async () => {
        await onAgentPending(deviceId);
    });
};

const notifyAgentLeft = async (deviceId: string) => {
    const [{ onAgentLeft }] = vi.mocked(setupAgentLeftEvent).mock.calls[0];
    await act(async () => {
        await onAgentLeft(deviceId);
    });
};

const setup = async ({ liveCaptionsEnabled = true }: { liveCaptionsEnabled?: boolean } = {}) => {
    vi.mocked(useLiveCaptionsFeatureEnabled).mockReturnValue(liveCaptionsEnabled);
    state.agentIdentities = [];

    const rendered = renderHook(() => useMlsSession(createParams()));

    await act(async () => {
        await rendered.result.current.handleMlsSetup(
            MEETING_LINK_NAME,
            'access-token',
            MEETING_PASSWORD,
            false,
            'actionable',
            onSyncFailed
        );
    });

    // Only what happens after joining is under test.
    meetCoreClient.listPendingAgents.mockClear();
    reportMeetError.mockClear();

    // An agent turning up in the room is what prompts a catch-up pass.
    const agentJoins = async () => {
        state.agentIdentities = [`${STT_AGENT_PREFIX}test-device`];
        rendered.rerender();
        await act(async () => {
            await vi.advanceTimersByTimeAsync(RECONCILE_DELAY_MS);
        });
    };

    return { ...rendered, agentJoins };
};

const reconcileWarnings = () =>
    reportMeetError.mock.calls.filter(([label]) => label === 'Captions agent was still unadmitted when reconciling');

describe('useMlsSession', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.clearAllMocks();
        vi.mocked(useFlag).mockReturnValue(false);
        meetCoreClient = createMeetCoreClient();
        vi.mocked(useMeetCoreClient).mockReturnValue(meetCoreClient as unknown as MeetCoreClient);
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    describe('when joining the MLS session fails', () => {
        const joinMeetingFailing = (error: unknown = new Error('join failed')) => {
            meetCoreClient.joinMeeting.mockRejectedValue(error);
            return renderHook(() => useMlsSession(createParams())).result.current;
        };

        it('throws without telling the user when asked to notify only actionable errors', async () => {
            const { handleMlsSetup } = joinMeetingFailing();

            await expect(
                handleMlsSetup(MEETING_LINK_NAME, 'access-token', MEETING_PASSWORD, false, 'actionable', onSyncFailed)
            ).rejects.toMatchObject({ message: expect.stringContaining('MLS setup failed'), userNotified: false });
            expect(notifyError).not.toHaveBeenCalled();
        });

        it('does not start polling for group keys', async () => {
            const { handleMlsSetup } = joinMeetingFailing();

            await expect(
                handleMlsSetup(MEETING_LINK_NAME, 'access-token', MEETING_PASSWORD, false, 'actionable', onSyncFailed)
            ).rejects.toThrow();
            expect(startGroupKeyPolling).not.toHaveBeenCalled();
        });

        it.each([
            { error: MeetCoreErrorEnum.CheckDeviceClock, hint: 'clock' },
            { error: MeetCoreErrorEnum.MlsServerVersionNotSupported, hint: 'latest version' },
        ])(
            'still tells the user how to fix $hint errors when asked to notify only actionable errors',
            async ({ error, hint }) => {
                const { handleMlsSetup } = joinMeetingFailing(error);

                await expect(
                    handleMlsSetup(
                        MEETING_LINK_NAME,
                        'access-token',
                        MEETING_PASSWORD,
                        false,
                        'actionable',
                        onSyncFailed
                    )
                ).rejects.toMatchObject({ coreError: error, userNotified: true });
                expect(notifyError).toHaveBeenCalledTimes(1);
                expect(notifyError).toHaveBeenCalledWith(expect.stringContaining(hint));
            }
        );

        it.each(
            [
                MeetCoreErrorEnum.CheckDeviceClock,
                MeetCoreErrorEnum.MlsServerVersionNotSupported,
                MeetCoreErrorEnum.MaxRetriesReached,
            ].map((error) => ({ error, name: MeetCoreErrorEnum[error] }))
        )('leaves telling the user about $name to the caller when asked to notify nothing', async ({ error }) => {
            const { handleMlsSetup } = joinMeetingFailing(error);

            await expect(
                handleMlsSetup(MEETING_LINK_NAME, 'access-token', MEETING_PASSWORD, false, 'none', onSyncFailed)
            ).rejects.toMatchObject({ coreError: error, userNotified: false });
            expect(notifyError).not.toHaveBeenCalled();
        });
    });

    it('publishes the group key of the joined session', async () => {
        const listener = vi.fn();
        const unsubscribe = subscribeToGroupKey(listener);

        await setup();
        unsubscribe();

        expect(listener).toHaveBeenCalledWith('group-key', 1n);
    });

    it('starts polling for group keys once meet-core joined the meeting', async () => {
        const join = Promise.withResolvers<void>();
        meetCoreClient.joinMeeting.mockReturnValue(join.promise);
        const { result } = renderHook(() => useMlsSession(createParams()));

        let setup: Promise<unknown> = Promise.resolve();
        await act(async () => {
            setup = result.current.handleMlsSetup(
                MEETING_LINK_NAME,
                'access-token',
                MEETING_PASSWORD,
                false,
                'actionable',
                onSyncFailed
            );
        });
        expect(startGroupKeyPolling).not.toHaveBeenCalled();

        await act(async () => {
            join.resolve();
            await setup;
        });
        expect(startGroupKeyPolling).toHaveBeenCalledTimes(1);
    });

    it.each([
        { name: 'Failed', state: MlsSyncStateInfo.Failed, expectedCalls: 1 },
        { name: 'Retrying', state: MlsSyncStateInfo.Retrying, expectedCalls: 0 },
        { name: 'Success', state: MlsSyncStateInfo.Success, expectedCalls: 0 },
    ])('reports a $name MLS sync to the caller $expectedCalls times', async ({ state, expectedCalls }) => {
        await setup();
        const [{ onMlsSyncStateChanged }] = vi.mocked(setupWasmDependencies).mock.calls[0];

        onMlsSyncStateChanged?.(state);

        expect(onSyncFailed).toHaveBeenCalledTimes(expectedCalls);
    });

    it('starts the pending agents sweep only after the join read the group state', async () => {
        vi.mocked(useLiveCaptionsFeatureEnabled).mockReturnValue(true);
        let finishGroupStateRefresh = () => {};
        const params = {
            ...createParams(),
            refreshMlsGroupState: vi.fn(
                () =>
                    new Promise<void>((resolve) => {
                        finishGroupStateRefresh = resolve;
                    })
            ),
        };
        const { result } = renderHook(() => useMlsSession(params));

        let join: Promise<unknown> = Promise.resolve();
        await act(async () => {
            join = result.current.handleMlsSetup(
                MEETING_LINK_NAME,
                'access-token',
                MEETING_PASSWORD,
                false,
                'actionable',
                onSyncFailed
            );
        });

        expect(meetCoreClient.getGroupKey).toHaveBeenCalled();
        expect(meetCoreClient.listPendingAgents).not.toHaveBeenCalled();

        await act(async () => {
            finishGroupStateRefresh();
            await join;
        });

        expect(meetCoreClient.listPendingAgents).toHaveBeenCalledWith(MEETING_LINK_NAME);
    });

    it('admits an agent the wasm side reports as pending', async () => {
        await setup();

        await notifyAgentPending(AGENT_DEVICE_ID);

        expect(meetCoreClient.admitAgent).toHaveBeenCalledWith(MEETING_LINK_NAME, AGENT_DEVICE_ID, MEETING_PASSWORD);
    });

    // meet-core staggers the commit by rank and drops out if the epoch already advanced, so there is
    // no client-side election left to gate this.
    it('admits without waiting to be elected', async () => {
        await setup();

        await notifyAgentPending(AGENT_DEVICE_ID);

        expect(meetCoreClient.admitAgent).toHaveBeenCalledTimes(1);
    });

    it('treats an agent still listed as pending after the event as nothing to report', async () => {
        const { agentJoins } = await setup();

        await notifyAgentPending(AGENT_DEVICE_ID);
        // The backend has not caught up with the admission we just made, which is ordinary.
        meetCoreClient.listPendingAgents.mockResolvedValue([AGENT_DEVICE_ID]);

        await agentJoins();

        expect(reconcileWarnings()).toHaveLength(0);
    });

    it('admits and reports an agent that no pending event ever arrived for', async () => {
        const { agentJoins } = await setup();

        // Pending, yet neither the event nor the catch-up pass at join time knew about it.
        meetCoreClient.listPendingAgents.mockResolvedValue([AGENT_DEVICE_ID]);
        await agentJoins();

        expect(meetCoreClient.admitAgent).toHaveBeenCalledWith(MEETING_LINK_NAME, AGENT_DEVICE_ID, MEETING_PASSWORD);
        expect(reconcileWarnings()).toHaveLength(1);
    });

    it('waits out the grace period before reconciling', async () => {
        const { rerender } = await setup();

        meetCoreClient.listPendingAgents.mockResolvedValue([AGENT_DEVICE_ID]);
        state.agentIdentities = [`${STT_AGENT_PREFIX}test-device`];
        rerender();
        await act(async () => {
            await vi.advanceTimersByTimeAsync(RECONCILE_DELAY_MS - 1);
        });

        expect(meetCoreClient.listPendingAgents).not.toHaveBeenCalled();
    });

    it('admits again when an admission never took effect', async () => {
        const { agentJoins } = await setup();

        await notifyAgentPending(AGENT_DEVICE_ID);
        expect(meetCoreClient.admitAgent).toHaveBeenCalledTimes(1);

        // The backend still lists it once the admission should long since have settled, so it never
        // made it into the group.
        meetCoreClient.listPendingAgents.mockResolvedValue([AGENT_DEVICE_ID]);
        await act(async () => {
            await vi.advanceTimersByTimeAsync(ADMISSION_SETTLE_MS);
        });
        await agentJoins();

        expect(meetCoreClient.admitAgent).toHaveBeenCalledTimes(2);
        expect(reconcileWarnings()).toHaveLength(1);
    });

    it('does not poll for pending agents while the feature is off', async () => {
        const { agentJoins } = await setup({ liveCaptionsEnabled: false });

        meetCoreClient.listPendingAgents.mockResolvedValue([AGENT_DEVICE_ID]);
        await agentJoins();

        expect(meetCoreClient.listPendingAgents).not.toHaveBeenCalled();
    });

    // Otherwise whether the agent reaches the group would depend on which participant holds the flag.
    it('still admits an agent another client summoned while the feature is off', async () => {
        await setup({ liveCaptionsEnabled: false });

        await notifyAgentPending(AGENT_DEVICE_ID);

        expect(meetCoreClient.admitAgent).toHaveBeenCalledWith(MEETING_LINK_NAME, AGENT_DEVICE_ID, MEETING_PASSWORD);
    });

    it('admits an agent again after it has left and come back', async () => {
        await setup();

        await notifyAgentPending(AGENT_DEVICE_ID);
        await notifyAgentLeft(AGENT_DEVICE_ID);
        await notifyAgentPending(AGENT_DEVICE_ID);

        expect(meetCoreClient.admitAgent).toHaveBeenCalledTimes(2);
    });
});
