import type { claimHappinessPrompt } from './happinessPrompt';
import { DEFAULT_HAPPINESS_PROMPT_CONFIG, getHappinessSentiment, parseHappinessPromptConfig } from './happinessPrompt';

let claim: typeof claimHappinessPrompt;
const now = Date.parse('2026-12-03T12:00:00Z');
const hour = 60 * 60 * 1000;
const labels = { survey: 'baseline-v1', surveyArm: 'baseline' };
const config = { ...DEFAULT_HAPPINESS_PROMPT_CONFIG, ...labels };

beforeEach(async () => {
    localStorage.clear();
    vi.resetModules();
    claim = (await import('./happinessPrompt')).claimHappinessPrompt;
});
afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

it('requires survey labels and defaults only omitted numeric settings', () => {
    expect(parseHappinessPromptConfig(JSON.stringify(labels))).toEqual(config);
    expect(parseHappinessPromptConfig(JSON.stringify({ ...labels, oneIn: 200, cooldownHours: 0 }))).toEqual({
        ...config,
        oneIn: 200,
        cooldownHours: 0,
    });
    expect(parseHappinessPromptConfig()).toBeUndefined();
});
it.each(['invalid', 'null', '[]', '{}', '{"survey":"baseline"}'])('disables invalid payload %s', (payload) => {
    expect(parseHappinessPromptConfig(payload)).toBeUndefined();
});
it.each([null, 1, {}, '', '   ', 'a'.repeat(101)])('rejects invalid survey labels (%j)', (label) => {
    expect(parseHappinessPromptConfig(JSON.stringify({ ...labels, survey: label }))).toBeUndefined();
    expect(parseHappinessPromptConfig(JSON.stringify({ ...labels, surveyArm: label }))).toBeUndefined();
});
it.each([
    { oneIn: 0 },
    { oneIn: 1.5 },
    { oneIn: null },
    { oneIn: '100' },
    { maxPrompts: 0 },
    { maxPrompts: 1.5 },
    { cooldownHours: -1 },
    { cooldownHours: null },
    { periodHours: 0 },
    { periodHours: -1 },
    { periodHours: '24' },
    { maxPromptsPerDay: 2 },
])('disables invalid settings %j instead of substituting defaults', (settings) => {
    expect(parseHappinessPromptConfig(JSON.stringify({ ...labels, ...settings }))).toBeUndefined();
});
it('accepts survey labels up to 100 characters', () => {
    const label = 'a'.repeat(100);
    expect(parseHappinessPromptConfig(JSON.stringify({ survey: label, surveyArm: label }))).toEqual({
        ...config,
        survey: label,
        surveyArm: label,
    });
});
it.each([
    [1, 'Negative'],
    [2, 'Negative'],
    [3, 'Neutral'],
    [4, 'Positive'],
    [5, 'Positive'],
] as const)('maps rating %s to %s', (rating, sentiment) => expect(getHappinessSentiment(rating)).toBe(sentiment));
it('draws once per answer at 1/X and leaves missed draws out of storage', async () => {
    expect(await claim('off', false, config, now, () => 0)).toBe(false);
    expect(await claim('miss', true, config, now, () => 0.01)).toBe(false);
    expect(localStorage.getItem('lumo-happiness-prompt')).toBeNull();
    expect(await claim('miss', true, config, now, () => 0)).toBe(false);
    expect(await claim('hit', true, config, now, () => 0.009)).toBe(true);
    expect(await claim('hit', true, config, now + 24 * hour, () => 0)).toBe(false);
    expect(JSON.parse(localStorage.getItem('lumo-happiness-prompt')!)).toEqual([now]);
});
it.each([24, 48])('enforces one prompt in a rolling %s-hour window', async (periodHours) => {
    const settings = { ...config, periodHours };
    expect(await claim('first', true, settings, now, () => 0)).toBe(true);
    expect(await claim('capped', true, settings, now + periodHours * hour - 1, () => 0)).toBe(false);
    expect(await claim('next', true, settings, now + periodHours * hour, () => 0)).toBe(true);
    expect(JSON.parse(localStorage.getItem('lumo-happiness-prompt')!)).toEqual([now + periodHours * hour]);
});
it('allows two per 24 hours while independently enforcing the three-hour cooldown', async () => {
    const settings = { ...config, maxPrompts: 2 };
    expect(await claim('first', true, settings, now, () => 0)).toBe(true);
    expect(await claim('soon', true, settings, now + 3 * hour - 1, () => 0)).toBe(false);
    expect(await claim('second', true, settings, now + 3 * hour, () => 0)).toBe(true);
    expect(await claim('capped', true, settings, now + 6 * hour, () => 0)).toBe(false);
});
it('retains a cooldown longer than the rolling count window', async () => {
    const settings = { ...config, cooldownHours: 48 };
    expect(await claim('first', true, settings, now, () => 0)).toBe(true);
    expect(await claim('still-cooling', true, settings, now + 48 * hour - 1, () => 0)).toBe(false);
    expect(await claim('next', true, settings, now + 48 * hour, () => 0)).toBe(true);
});
it('shares exposure history between surveys and module reloads', async () => {
    expect(await claim('first', true, config, now, () => 0)).toBe(true);
    vi.resetModules();
    const nextClaim = (await import('./happinessPrompt')).claimHappinessPrompt;
    expect(await nextClaim('next', true, { ...config, survey: 'experiment' }, now + 5 * hour, () => 0)).toBe(false);
});
it('does not consume the rolling allowance if visibility is lost while waiting for the storage lock', async () => {
    const waiting = Promise.withResolvers<void>();
    let visible = true;
    vi.stubGlobal('navigator', {
        locks: {
            request: async (_key: string, callback: () => boolean) => {
                await waiting.promise;
                return callback();
            },
        },
    });
    const pending = claim(
        'hidden-before-lock',
        true,
        config,
        now,
        () => 0,
        () => visible
    );
    visible = false;
    waiting.resolve();
    expect(await pending).toBe(false);
    expect(localStorage.getItem('lumo-happiness-prompt')).toBeNull();
    expect(await claim('visible-next-answer', true, config, now, () => 0)).toBe(true);
    expect(JSON.parse(localStorage.getItem('lumo-happiness-prompt')!)).toEqual([now]);
});
it.each(['getItem', 'setItem'] as const)('skips if storage %s fails', async (method) => {
    vi.stubGlobal('localStorage', {
        getItem: () => {
            if (method === 'getItem') {
                throw new Error('unavailable');
            }
            return null;
        },
        setItem: () => {
            throw new Error('unavailable');
        },
    });
    expect(await claim('first', true, config, now, () => 0)).toBe(false);
});
it.each(['bad-json', '{}', '[null]', '["yesterday"]'])('skips corrupt history %s', async (history) => {
    localStorage.setItem('lumo-happiness-prompt', history);
    expect(await claim('first', true, config, now, () => 0)).toBe(false);
    expect(localStorage.getItem('lumo-happiness-prompt')).toBe(history);
});
