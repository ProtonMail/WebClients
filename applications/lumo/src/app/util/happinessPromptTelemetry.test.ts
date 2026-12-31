import { telemetry } from '@proton/shared/lib/telemetry';

import { sendHappinessPromptParticipationEvent, setLumoTelemetryEnabled } from './telemetry';

const { isEnabled } = vi.hoisted(() => ({ isEnabled: vi.fn() }));
vi.mock('@proton/unleash/standaloneClient', () => ({ getStandaloneUnleashClient: () => ({ isEnabled }) }));
vi.mock('@proton/shared/lib/telemetry', () => ({ telemetry: { sendCustomEvent: vi.fn() } }));

beforeEach(() => {
    vi.clearAllMocks();
    setLumoTelemetryEnabled(true);
    isEnabled.mockReturnValue(true);
});
afterEach(() => setLumoTelemetryEnabled(false));

it.each(['shown', 'answered'] as const)('sends only frozen survey labels and the %s event', (eventType) => {
    const config = { survey: 'experiment-v1', surveyArm: 'control', oneIn: 100, periodHours: 24 };
    expect(sendHappinessPromptParticipationEvent(eventType, config)).toBe(true);
    expect(isEnabled).toHaveBeenCalledExactlyOnceWith('LumoHappinessPromptTelemetry');
    expect(vi.mocked(telemetry.sendCustomEvent).mock.calls).toEqual([
        ['lumo-happiness-prompt-event', { eventType, survey: 'experiment-v1', surveyArm: 'control' }],
    ]);
});

it.each([
    { consent: false, flag: true },
    { consent: true, flag: false },
])('requires consent and the dedicated flag (%j)', ({ consent, flag }) => {
    setLumoTelemetryEnabled(consent);
    isEnabled.mockReturnValue(flag);
    expect(sendHappinessPromptParticipationEvent('shown', { survey: 'baseline', surveyArm: 'baseline' })).toBe(false);
    expect(telemetry.sendCustomEvent).not.toHaveBeenCalled();
});
