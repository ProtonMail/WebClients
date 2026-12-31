import { LumoClientType } from '@proton/lumo-api-client/types-api';

import { sendHappinessPromptParticipationEvent } from '../../util/telemetry';

const { client } = vi.hoisted(() => ({ client: { isEnabled: vi.fn(), getVariant: vi.fn() } }));
vi.mock('../../util/telemetry', () => ({ sendHappinessPromptParticipationEvent: vi.fn(() => true) }));
vi.mock('@proton/unleash/standaloneClient', () => ({ getStandaloneUnleashClient: () => client }));
const body = { model: 'lumo-max', stream: true, messages: [], lumo: { client_type: LumoClientType.Frontend } };
const config = {
    survey: 'experiment',
    surveyArm: 'control',
    oneIn: 100,
    maxPrompts: 1,
    periodHours: 24,
    cooldownHours: 3,
};

beforeEach(() => {
    vi.resetModules();
    vi.mocked(sendHappinessPromptParticipationEvent).mockReset().mockReturnValue(true);
    client.isEnabled.mockReturnValue(true);
    client.getVariant.mockReturnValue({
        name: 'Config',
        enabled: true,
        payload: { type: 'json', value: JSON.stringify(config) },
    });
});
it('freezes configuration at completion and retains it for a recent answer revisited later', async () => {
    const store = await import('./lastRequestStore');
    store.recordLastRequest('conversation', 'answer', body);
    expect(store.getHappinessPromptConfigForMessage('conversation', 'answer')).toBeUndefined();
    store.completeFeedbackRequest('conversation', 'answer', false);
    client.getVariant.mockReturnValue({
        name: 'Config',
        enabled: true,
        payload: { type: 'json', value: '{"survey":"later","surveyArm":"treatment"}' },
    });
    store.completeFeedbackRequest('conversation', 'answer', false);
    expect(store.getHappinessPromptConfigForMessage('conversation', 'answer')).toEqual(config);
    expect(store.getLastRequestForMessage('conversation', 'answer')).toEqual(body);
    expect(store.getHappinessPromptConfigForMessage('conversation', 'old-answer')).toBeUndefined();
});
it.each(['excluded', 'disabled', 'invalid'] as const)('does not make %s generations eligible later', async (reason) => {
    const store = await import('./lastRequestStore');
    store.recordLastRequest('conversation', 'answer', body);
    if (reason === 'disabled') {
        client.isEnabled.mockReturnValue(false);
    }
    if (reason === 'invalid') {
        client.getVariant.mockReturnValue({ name: 'Config', enabled: true, payload: { type: 'json', value: '{}' } });
    }
    store.completeFeedbackRequest('conversation', 'answer', reason === 'excluded');
    expect(store.getHappinessPromptConfigForMessage('conversation', 'answer')).toBeUndefined();
    client.isEnabled.mockReturnValue(true);
    client.getVariant.mockReturnValue({
        name: 'Config',
        enabled: true,
        payload: { type: 'json', value: JSON.stringify(config) },
    });
    store.completeFeedbackRequest('conversation', 'answer', false);
    expect(store.getHappinessPromptConfigForMessage('conversation', 'answer')).toBeUndefined();
});
it('does not inherit eligibility on the next answer or after request eviction', async () => {
    const store = await import('./lastRequestStore');
    store.recordLastRequest('conversation', 'answer', body);
    store.completeFeedbackRequest('conversation', 'answer', false);
    store.recordLastRequest('conversation', 'next', body);
    expect(store.getHappinessPromptConfigForMessage('conversation', 'next')).toBeUndefined();
    for (let i = 0; i < 5; i++) store.recordLastRequest(`other-${i}`, `answer-${i}`, body);
    expect(store.getLastRequestForMessage('conversation', 'next')).toBeUndefined();
});

it('counts three displayed polls and two first selections, independently of repeated UI lifecycle events', async () => {
    const store = await import('./lastRequestStore');
    for (const answer of ['dismissed', 'details', 'direct']) {
        store.recordLastRequest('conversation', answer, body);
        store.completeFeedbackRequest('conversation', answer, false);
        store.trackHappinessPromptParticipation('conversation', answer, 'shown');
        store.trackHappinessPromptParticipation('conversation', answer, 'shown');
        if (answer !== 'dismissed') {
            store.trackHappinessPromptParticipation('conversation', answer, 'answered');
            // A stream update or UI remount must not create another participation event.
            store.recordLastRequest('conversation', answer, body);
            store.trackHappinessPromptParticipation('conversation', answer, 'shown');
            store.trackHappinessPromptParticipation('conversation', answer, 'answered');
        }
    }
    expect(vi.mocked(sendHappinessPromptParticipationEvent).mock.calls).toEqual([
        ['shown', config],
        ['shown', config],
        ['answered', config],
        ['shown', config],
        ['answered', config],
    ]);
});

it('does not count missing, evicted or unshown polls and keeps the original labels', async () => {
    const store = await import('./lastRequestStore');
    store.trackHappinessPromptParticipation('conversation', 'answer', 'shown');
    store.recordLastRequest('conversation', 'answer', body);
    store.completeFeedbackRequest('conversation', 'answer', false);
    store.trackHappinessPromptParticipation('conversation', 'answer', 'answered');
    expect(sendHappinessPromptParticipationEvent).not.toHaveBeenCalled();
    store.trackHappinessPromptParticipation('conversation', 'answer', 'shown');
    client.getVariant.mockReturnValue({
        name: 'Config',
        enabled: true,
        payload: { type: 'json', value: '{"survey":"changed","surveyArm":"other"}' },
    });
    store.completeFeedbackRequest('conversation', 'answer', false);
    store.trackHappinessPromptParticipation('conversation', 'answer', 'answered');
    for (let i = 0; i < 5; i++) store.recordLastRequest(`other-${i}`, `answer-${i}`, body);
    store.trackHappinessPromptParticipation('conversation', 'answer', 'shown');
    store.trackHappinessPromptParticipation('conversation', 'answer', 'answered');
    expect(vi.mocked(sendHappinessPromptParticipationEvent).mock.calls).toEqual([
        ['shown', config],
        ['answered', config],
    ]);
});

it('does not report an answer without a consented, enabled impression', async () => {
    const store = await import('./lastRequestStore');
    store.recordLastRequest('conversation', 'answer', body);
    store.completeFeedbackRequest('conversation', 'answer', false);
    vi.mocked(sendHappinessPromptParticipationEvent).mockReturnValue(false);
    store.trackHappinessPromptParticipation('conversation', 'answer', 'shown');
    store.trackHappinessPromptParticipation('conversation', 'answer', 'answered');
    expect(vi.mocked(sendHappinessPromptParticipationEvent).mock.calls).toEqual([['shown', config]]);
});
