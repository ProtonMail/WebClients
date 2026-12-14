import type { Mock } from 'vitest';

import { getStateKey } from '@proton/pass/lib/auth/fork';
import { ReauthAction } from '@proton/pass/lib/auth/reauth';
import browser from '@proton/pass/lib/globals/browser';
import { reducerMap } from '@proton/pass/store/reducers';
import { getEpoch } from '@proton/pass/utils/time/epoch';

import { WorkerMessageType } from '../../../types/messages';
import { InlineToastAction } from '../../content/constants.runtime';
import type * as ChannelMock from '../__mocks__/channel';
import { WorkerContext } from '../context/inject';
import { createInlineService } from './inline';

vi.mock('../channel');

const { mockHandlers } = (await import('../channel')) as typeof ChannelMock;

const tabsSendMessage = browser.tabs.sendMessage as Mock;
const tabsCreate = browser.tabs.create as Mock;
const sessionSet = vi.fn().mockResolvedValue(undefined);

const OWNER_TAB = 42;
const OTHER_TAB = 43;
const PROMPT_TRIGGER_DELAY = 3_000;
const DAY_MS = 24 * 3_600 * 1_000;
const TWO_PASSWORD_MODE = 2;

type UserOptions = { sso?: boolean; twoPassword?: boolean };

const createState = ({ sso = false, twoPassword = false }: UserOptions = {}, dismissedAt?: number) =>
    ({
        prompts: {
            dismissals: dismissedAt ? { 'offline-setup': { count: 1, lastDismissedAt: dismissedAt } } : {},
            shownAt: {},
        },
        user: {
            user: { ID: 'user-id', Email: 'user@example.com', Flags: { sso } },
            userSettings: { Password: { Mode: twoPassword ? TWO_PASSWORD_MODE : 1 } },
        },
    }) as any;

const setContext = (state: any, { offlinePassword = false } = {}) =>
    WorkerContext.set({
        getState: () => ({ authorized: true }),
        authStore: { hasOfflineComponents: () => false, hasOfflinePassword: () => offlinePassword },
        service: {
            connectivity: { online: true },
            store: {
                getState: () => state,
                dispatch: (action: any) => (state.prompts = reducerMap.prompts(state.prompts, action)),
            },
        },
    } as any);

const lastListener = () => {
    const { calls } = (browser.tabs.onUpdated.addListener as Mock).mock;
    return calls[calls.length - 1][0];
};

const navigate = (tabId: number, { active = true } = {}) =>
    lastListener()(tabId, { status: 'complete' }, { id: tabId, url: 'https://example.com', active });

const flushPromptDelay = async () => {
    await vi.advanceTimersByTimeAsync(PROMPT_TRIGGER_DELAY);
};

const toastOpenCalls = () =>
    tabsSendMessage.mock.calls.filter(([, message]) => message.type === WorkerMessageType.INLINE_TOAST_OPEN);

describe('on-page offline prompt trigger', () => {
    let state: any;

    beforeEach(() => {
        vi.useFakeTimers();
        tabsSendMessage.mockResolvedValue(true);
        tabsCreate.mockResolvedValue({});
        (browser as any).storage = { session: { set: sessionSet } };
        state = createState();
        setContext(state);
        createInlineService();
    });

    afterEach(() => {
        vi.useRealTimers();
        WorkerContext.clear();
        vi.clearAllMocks();
    });

    const showOnce = async () => {
        navigate(OWNER_TAB);
        await flushPromptDelay();
        tabsSendMessage.mockClear();
    };

    test('shows the prompt in the first tab that navigates', async () => {
        navigate(OWNER_TAB);
        await flushPromptDelay();

        expect(toastOpenCalls()).toEqual([
            [
                OWNER_TAB,
                expect.objectContaining({
                    payload: {
                        action: InlineToastAction.OFFLINE_SETUP,
                        data: expect.objectContaining({ id: 'offline-onpage', title: 'Set up offline access' }),
                    },
                }),
                { frameId: 0 },
            ],
        ]);
    });

    test('records the display in the prompt ledger', async () => {
        await showOnce();
        expect(state.prompts.shownAt).toEqual({ 'offline-onpage': getEpoch() });
    });

    test('does not give the prompt to a background tab', async () => {
        navigate(OTHER_TAB, { active: false });
        await flushPromptDelay();
        expect(toastOpenCalls()).toEqual([]);

        navigate(OWNER_TAB);
        await flushPromptDelay();
        expect(toastOpenCalls().map(([tabId]) => tabId)).toEqual([OWNER_TAB]);
    });

    test('does not show the prompt again in any tab within a day', async () => {
        await showOnce();

        vi.advanceTimersByTime(DAY_MS - PROMPT_TRIGGER_DELAY - 1_000);
        navigate(OWNER_TAB);
        navigate(OTHER_TAB);
        await flushPromptDelay();

        expect(toastOpenCalls()).toEqual([]);
    });

    test('shows an ignored prompt again a day later', async () => {
        await showOnce();

        vi.advanceTimersByTime(DAY_MS);
        navigate(OTHER_TAB);
        await flushPromptDelay();

        expect(toastOpenCalls().map(([tabId]) => tabId)).toEqual([OTHER_TAB]);
    });

    test('does not show the prompt again after a service worker restart', async () => {
        await showOnce();

        createInlineService();
        navigate(OWNER_TAB);
        await flushPromptDelay();

        expect(toastOpenCalls()).toEqual([]);
    });

    test('shows the prompt on the next navigation when the toast failed to open', async () => {
        tabsSendMessage.mockRejectedValueOnce(new Error('no receiver'));
        await showOnce();
        expect(state.prompts.shownAt).toEqual({});

        navigate(OWNER_TAB);
        await flushPromptDelay();

        expect(toastOpenCalls().map(([tabId]) => tabId)).toEqual([OWNER_TAB]);
    });

    test('opens one toast when tabs update twice within the delay', async () => {
        navigate(OWNER_TAB);
        navigate(OTHER_TAB);
        await flushPromptDelay();

        expect(toastOpenCalls().map(([tabId]) => tabId)).toEqual([OTHER_TAB]);
    });

    test('does not open a pending prompt dismissed during the delay', async () => {
        navigate(OWNER_TAB);
        await mockHandlers.get(WorkerMessageType.PROMPT_DISMISS)?.(
            { type: WorkerMessageType.PROMPT_DISMISS, payload: { id: 'offline-onpage' } },
            {}
        );
        await flushPromptDelay();

        expect(toastOpenCalls()).toEqual([]);
    });

    test('does not show the prompt again once dismissed', async () => {
        await showOnce();
        await mockHandlers.get(WorkerMessageType.PROMPT_DISMISS)?.(
            { type: WorkerMessageType.PROMPT_DISMISS, payload: { id: 'offline-onpage' } },
            {}
        );

        createInlineService();
        vi.advanceTimersByTime(7 * DAY_MS);
        navigate(OWNER_TAB);
        await flushPromptDelay();

        expect(toastOpenCalls()).toEqual([]);
    });

    test('does not show the prompt again once its action was used', async () => {
        await showOnce();
        await mockHandlers.get(WorkerMessageType.OFFLINE_SETUP_OPEN)?.(
            { type: WorkerMessageType.OFFLINE_SETUP_OPEN, payload: {} },
            {}
        );

        vi.advanceTimersByTime(DAY_MS);
        navigate(OWNER_TAB);
        await flushPromptDelay();

        expect(toastOpenCalls()).toEqual([]);
    });
});

describe('on-page offline prompt action', () => {
    const openSetup = () =>
        mockHandlers.get(WorkerMessageType.OFFLINE_SETUP_OPEN)?.(
            { type: WorkerMessageType.OFFLINE_SETUP_OPEN, payload: {} },
            {}
        );

    beforeEach(() => {
        tabsCreate.mockResolvedValue({});
        (browser as any).storage = { session: { set: sessionSet } };
        createInlineService();
    });

    afterEach(() => {
        WorkerContext.clear();
        vi.clearAllMocks();
    });

    test('opens the settings page for a regular user', async () => {
        setContext(createState());
        await openSetup();

        expect(tabsCreate).toHaveBeenCalledTimes(1);
        expect(tabsCreate.mock.calls[0][0].url).toMatch(/\/settings\.html#\/general\?offline=setup$/);
        expect(sessionSet).not.toHaveBeenCalled();
    });

    test.each([
        ['an SSO user', { sso: true }],
        ['a two-password user', { twoPassword: true }],
    ])('forks to account directly for %s', async (_, options) => {
        setContext(createState(options));
        await openSetup();

        expect(tabsCreate).toHaveBeenCalledTimes(1);
        const url = new URL(tabsCreate.mock.calls[0][0].url, 'https://account.example.com');
        expect(url.pathname).toMatch(/\/authorize$/);
        expect(url.searchParams.get('prompt')).toBe('login');
        expect(url.searchParams.get('promptBypass')).toBe('none');
        expect(url.searchParams.get('promptType')).toBe('offline');
        expect(url.searchParams.get('email')).toBe('user@example.com');

        const state = url.searchParams.get('state')!;
        expect(sessionSet).toHaveBeenCalledWith({
            [getStateKey(state)]: JSON.stringify({
                type: 'reauth',
                userID: 'user-id',
                reauth: { type: ReauthAction.OFFLINE_SETUP },
            }),
        });
    });

    test('opens the settings page when the SSO user already has an offline password', async () => {
        setContext(createState({ sso: true }), { offlinePassword: true });
        await openSetup();

        expect(tabsCreate.mock.calls[0][0].url).toMatch(/\/settings\.html#\/general\?offline=setup$/);
        expect(sessionSet).not.toHaveBeenCalled();
    });
});
