import { renderHook } from '@testing-library/react';

import { useWelcomeFlags } from '@proton/account/welcomeFlags';
import { TelemetryMailOnboardingEvents, TelemetryMeasurementGroups } from '@proton/shared/lib/api/telemetry';
import { tracker } from '@proton/telemetry-tracker/lib/tracker';
import { MailFeatureFlag } from '@proton/unleash/Flags';
import { useFlag } from '@proton/unleash/useFlag';

import { ONBOARDING_STEPS, useOnboardingTracking, useTrackOnboardingShown } from './onboardingEvents';
import { rememberWebSignup } from './signupOrigin';

vi.mock('@proton/account/welcomeFlags');

vi.mock('@proton/telemetry-tracker/lib/tracker', () => ({
    tracker: { emit: vi.fn(), startTimer: vi.fn() },
}));

const setReplay = (isReplay: boolean) => {
    vi.mocked(useWelcomeFlags).mockReturnValue({
        endReplay: vi.fn(),
        setDone: vi.fn(),
        startReplay: vi.fn(),
        welcomeFlags: { isWelcomeFlow: false, hasGenericWelcomeStep: false, isDone: false, isReplay },
    });
};

const getEmittedEvents = () =>
    vi
        .mocked(tracker.emit)
        .mock.calls.filter(([event]) => event.group === TelemetryMeasurementGroups.mailOnboarding)
        .map(([event]) => event.event);

describe('onboarding modal shown', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        sessionStorage.clear();
    });

    it('flushes flow_shown once the modal opens, even without a signup marker', () => {
        const { rerender } = renderHook(({ open }) => useTrackOnboardingShown(open, false), {
            initialProps: { open: false },
        });
        expect(tracker.emit).not.toHaveBeenCalled();

        rerender({ open: true });
        rerender({ open: true });
        rerender({ open: false });

        expect(getEmittedEvents()).toEqual([TelemetryMailOnboardingEvents.flowShown]);
        expect(tracker.emit).toHaveBeenCalledWith(
            expect.objectContaining({ delay: false }),
            {
                dimensions: { flow: 'onboarding', signupOrigin: 'unknown' },
                values: { timestampMs: expect.any(Number) },
            },
            { flushImmediately: true }
        );
    });

    it('includes the signup origin when the marker is present', () => {
        rememberWebSignup('?welcome=true&signupProduct=Mail');
        renderHook(() => useTrackOnboardingShown(true, false));

        const [, payload] = vi.mocked(tracker.emit).mock.calls[0];
        expect(payload?.dimensions).toEqual({ flow: 'onboarding', signupOrigin: 'mail_web_signup' });
    });

    it('does not send flow_shown on replay even if the signup marker is present', () => {
        rememberWebSignup('?welcome=true&signupProduct=Mail');
        const { rerender } = renderHook(({ isReplay }) => useTrackOnboardingShown(true, isReplay), {
            initialProps: { isReplay: true },
        });
        rerender({ isReplay: false });

        expect(tracker.emit).not.toHaveBeenCalled();
    });
});

describe('onboarding flow dismissal', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        sessionStorage.clear();
        rememberWebSignup('?welcome=true&signupProduct=Mail');
        setReplay(false);
    });

    it('sends flow_dismissed with the last displayed step', () => {
        const { result } = renderHook(() => useOnboardingTracking());

        result.current.trackStepLoaded(ONBOARDING_STEPS.welcome);
        result.current.trackStepLoaded(ONBOARDING_STEPS.themeSelection);
        result.current.trackFlowDismissed();

        const [event, payload] = vi.mocked(tracker.emit).mock.calls.at(-1) ?? [];
        expect(event?.event).toBe(TelemetryMailOnboardingEvents.flowDismissed);
        expect(payload?.dimensions).toMatchObject({ flow: 'onboarding', step: ONBOARDING_STEPS.themeSelection });
    });

    it('does not send flow_dismissed when no step was displayed', () => {
        const { result } = renderHook(() => useOnboardingTracking());

        result.current.trackFlowDismissed();

        expect(tracker.emit).not.toHaveBeenCalled();
    });

    it('does not send flow_dismissed when the modal closes after the flow finished', () => {
        const { result } = renderHook(() => useOnboardingTracking());

        result.current.trackStepLoaded(ONBOARDING_STEPS.welcome);
        result.current.trackFlowFinished();
        result.current.trackFlowDismissed();

        expect(getEmittedEvents()).toEqual([
            TelemetryMailOnboardingEvents.stepLoad,
            TelemetryMailOnboardingEvents.flowFinished,
        ]);
    });

    it('sends flow_dismissed once', () => {
        const { result } = renderHook(() => useOnboardingTracking());

        result.current.trackStepLoaded(ONBOARDING_STEPS.welcome);
        result.current.trackFlowDismissed();
        result.current.trackFlowDismissed();

        expect(getEmittedEvents().filter((name) => name === TelemetryMailOnboardingEvents.flowDismissed)).toHaveLength(
            1
        );
    });

    it('does not track anything on replay', () => {
        setReplay(true);
        const { result } = renderHook(() => useOnboardingTracking());

        result.current.trackStepLoaded(ONBOARDING_STEPS.welcome);
        result.current.trackFlowDismissed();

        expect(tracker.emit).not.toHaveBeenCalled();
    });
});

describe('onboarding without the signup marker', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        sessionStorage.clear();
        setReplay(false);
        vi.mocked(useFlag).mockReturnValue(false);
    });

    it('does not send detailed onboarding events with the flag off', () => {
        const { result } = renderHook(() => useOnboardingTracking());

        result.current.trackStepLoaded(ONBOARDING_STEPS.welcome);
        result.current.trackStepCompleted(ONBOARDING_STEPS.welcome);
        result.current.trackFlowFinished();
        result.current.trackFlowDismissed();

        expect(tracker.emit).not.toHaveBeenCalled();
    });

    it('sends detailed onboarding events when the flag turns on', () => {
        const { result, rerender } = renderHook(() => useOnboardingTracking());

        vi.mocked(useFlag).mockImplementation((flag) => {
            return flag === MailFeatureFlag.MailOnboardingTelemetryWithoutSignupMarker;
        });
        rerender();

        result.current.trackStepLoaded(ONBOARDING_STEPS.welcome);
        result.current.trackStepCompleted(ONBOARDING_STEPS.welcome);
        result.current.trackFlowFinished();

        expect(getEmittedEvents()).toEqual([
            TelemetryMailOnboardingEvents.stepLoad,
            TelemetryMailOnboardingEvents.stepCompleted,
            TelemetryMailOnboardingEvents.flowFinished,
        ]);
    });

    it('still excludes replays with the flag on', () => {
        vi.mocked(useFlag).mockReturnValue(true);
        setReplay(true);
        const { result } = renderHook(() => useOnboardingTracking());

        result.current.trackStepLoaded(ONBOARDING_STEPS.welcome);
        result.current.trackFlowFinished();

        expect(tracker.emit).not.toHaveBeenCalled();
    });
});
