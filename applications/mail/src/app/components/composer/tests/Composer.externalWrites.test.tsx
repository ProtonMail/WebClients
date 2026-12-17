// @vitest-environment jsdom
// jsdom kept: the rooster editor iframe needs iframe.contentDocument, which happy-dom lacks
import { useSyncExternalStore } from 'react';

import { act, fireEvent, waitFor } from '@testing-library/react';
import { useFlag as useUnleashFlag } from '@unleash/proxy-client-react';

import { getModelState } from '@proton/account/testing/getModelState';
import { userFulfilled } from '@proton/account/user';
import { useAssistant } from '@proton/llm/lib/hooks/useAssistant';
import { OpenedAssistantStatus } from '@proton/llm/lib/types';
import { MESSAGE_ACTIONS } from '@proton/mail-message/constants';
import { parseDOMStringToBodyElement } from '@proton/mail-message/helpers/parseDOMStringToBodyElement';
import { TelemetryMailComposerAssistantEvents } from '@proton/shared/lib/api/telemetry';
import { MIME_TYPES } from '@proton/shared/lib/constants';
import { sendTelemetryReport } from '@proton/shared/lib/helpers/metrics';
import type * as MetricsModule from '@proton/shared/lib/helpers/metrics';
import type { Member } from '@proton/shared/lib/interfaces/Member';
import type { UserModel } from '@proton/shared/lib/interfaces/User';
import { AI_ASSISTANT_ACCESS, type UserSettings } from '@proton/shared/lib/interfaces/UserSettings';
import { buildUser } from '@proton/shared/testing/buildUser';
import { MailFeatureFlag } from '@proton/unleash/Flags';

import { getCompleteAddress } from '../../../helpers/tests/cache';
import type { GeneratedKey } from '../../../helpers/tests/crypto';
import {
    addApiKeys,
    generateKeys,
    getAddressKeyCache,
    releaseCryptoProxy,
    setupCryptoProxyForTesting,
} from '../../../helpers/tests/crypto';
import { clearAll } from '../../../helpers/tests/helper';
import { tick } from '../../../helpers/tests/render';
import type { MailState } from '../../../store/store';
import { AddressID, ID, fromAddress, renderComposer, toAddress } from './Composer.test.helpers';

vi.setConfig({ testTimeout: 20000 });

vi.mock('@proton/shared/lib/helpers/metrics', async (importOriginal) => {
    return {
        ...(await importOriginal<typeof MetricsModule>()),
        sendTelemetryReport: vi.fn(),
    };
});

const INCOMPATIBLE_HARDWARE_TEXT = 'Hardware not compatible';

const QUOTE = '<blockquote class="protonmail_quote">The original message</blockquote>';

/** Past `updateDraftContent`'s 300ms debounce, after which the store holds the write. */
const CONTENT_DEBOUNCE = 400;

let fromKeys: GeneratedKey;

beforeAll(async () => {
    await setupCryptoProxyForTesting();
    fromKeys = await generateKeys('me', fromAddress);
});

afterAll(async () => {
    clearAll();
    await releaseCryptoProxy();
});

beforeEach(() => {
    clearAll();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    addApiKeys(false, toAddress, []);
});

afterEach(() => {
    vi.useRealTimers();
});

const renderNewMessageComposer = async (preloadedState: Partial<MailState> = {}) => {
    const address = getCompleteAddress({ ID: AddressID, Email: fromAddress, Signature: '<div>Alice</div>' });
    const rendered = await renderComposer({
        preloadedState: {
            addresses: getModelState([address]),
            addressKeys: getAddressKeyCache(address, [fromKeys]),
            ...preloadedState,
        },
        message: {
            localID: ID,
            data: { ID: undefined, MIMEType: MIME_TYPES.DEFAULT, Sender: { Name: '', Address: fromAddress } },
            draftFlags: { action: MESSAGE_ACTIONS.NEW },
            messageDocument: { document: parseDOMStringToBodyElement(`<div>What I typed</div>${QUOTE}`) },
        },
    });

    // The editor reports itself ready on mount, and the body-writer registration waits for that.
    await act(async () => {
        await tick();
    });

    return rendered;
};

describe('Composer writes reachable from outside it', () => {
    const settle = async (work: () => void) => {
        await act(async () => {
            work();
            vi.advanceTimersByTime(CONTENT_DEBOUNCE);
            await tick();
        });
    };

    const storedBody = (store: Awaited<ReturnType<typeof renderNewMessageComposer>>['store']) =>
        store.getState().messages[ID]?.messageDocument?.document?.innerHTML ?? '';

    describe('the body writer, published for as long as it is safe to write through', () => {
        // Signature/quote splitting is setMessageContentBeforeBlockquote's contract, tested in contentFromComposerMessage.test.ts.
        it('is registered once the editor is ready, and writes the body it is given', async () => {
            const { writers, composerID, store } = await renderNewMessageComposer();

            expect(writers.get(composerID)).toBeDefined();

            await settle(() => writers.get(composerID)!.write('Lumo wrote this'));

            expect(storedBody(store)).toContain('Lumo wrote this');
            expect(storedBody(store)).not.toContain('What I typed');
        });

        it('is withdrawn when the composer unmounts', async () => {
            const { writers, composerID, unmount } = await renderNewMessageComposer();

            act(() => {
                unmount();
            });

            expect(writers.get(composerID)).toBeUndefined();
        });
    });
});

/** Shared by every `useAssistant` caller in the tree, so closing the assistant re-renders them all. */
const createComposerAssistantStatusStore = () => {
    let status: OpenedAssistantStatus | undefined;
    const listeners = new Set<() => void>();
    const subscribe = (listener: () => void) => {
        listeners.add(listener);
        return () => {
            listeners.delete(listener);
        };
    };
    const getStatus = () => {
        return status;
    };

    return {
        set: (nextStatus: OpenedAssistantStatus | undefined) => {
            status = nextStatus;
            listeners.forEach((listener) => {
                listener();
            });
        },
        useStatus: () => {
            return useSyncExternalStore(subscribe, getStatus);
        },
    };
};

describe('Lumo icon for users with and without writing-assistant access', () => {
    const defaultUseAssistant = vi.mocked(useAssistant).getMockImplementation()!;
    let defaultUseFlag: ((name: string) => boolean) | undefined;
    const openAssistant = vi.fn();
    const initAssistant = vi.fn();
    const composerAssistantStatus = createComposerAssistantStatusStore();
    const userWithoutAccess = buildUser();
    const userWithAccess = buildUser({ NumLumo: 1 });

    beforeEach(() => {
        defaultUseFlag = vi.mocked(useUnleashFlag).getMockImplementation();
        openAssistant.mockClear();
        initAssistant.mockClear();
        vi.mocked(sendTelemetryReport).mockClear();
    });

    afterEach(() => {
        vi.mocked(useAssistant).mockImplementation(defaultUseAssistant);
        if (defaultUseFlag) {
            vi.mocked(useUnleashFlag).mockImplementation(defaultUseFlag);
        } else {
            vi.mocked(useUnleashFlag).mockReset();
        }
    });

    const setup = async ({
        scribeToLumo = true,
        user,
        aiFlag,
        openedAssistantStatus,
    }: {
        scribeToLumo?: boolean;
        user: UserModel;
        aiFlag: AI_ASSISTANT_ACCESS;
        openedAssistantStatus?: OpenedAssistantStatus;
    }) => {
        composerAssistantStatus.set(openedAssistantStatus);
        vi.mocked(useUnleashFlag).mockImplementation((name) => {
            return name === MailFeatureFlag.ScribeToLumo ? scribeToLumo : !!defaultUseFlag?.(name);
        });
        vi.mocked(useAssistant).mockImplementation((assistantID) => {
            const status = composerAssistantStatus.useStatus();
            return {
                ...defaultUseAssistant(assistantID),
                canShowAssistant: true,
                hasCompatibleHardware: false,
                openAssistant,
                initAssistant,
                openedAssistants: status && assistantID ? [{ id: assistantID, status }] : [],
                closeAssistant: () => {
                    composerAssistantStatus.set(undefined);
                },
                // Mirrors the real rule: a sticky assistant opens on mount only when it can be shown
                getIsStickyAssistant: (_: string, canShowAssistant: boolean) => {
                    return canShowAssistant;
                },
            };
        });

        const rendered = await renderNewMessageComposer({
            user: getModelState(user),
            userSettings: getModelState({
                Flags: {},
                Email: {},
                Phone: {},
                '2FA': {},
                AIAssistantFlags: aiFlag,
            } as UserSettings),
            member: getModelState({} as Member),
        });
        const lumoIcon = await rendered.findByTestId('composer:use-assistant-button');
        await waitFor(() => {
            expect(lumoIcon).toBeEnabled();
        });

        return { ...rendered, lumoIcon };
    };

    // The tooltip listens on the wrapper around the icon button, and opens after a delay
    const hover = async (lumoIcon: HTMLElement) => {
        await act(async () => {
            fireEvent.mouseEnter(lumoIcon.parentElement!);
            vi.advanceTimersByTime(1000);
        });
    };

    const hasSentShowAssistantReport = () => {
        return vi.mocked(sendTelemetryReport).mock.calls.some(([report]) => {
            return report.event === TelemetryMailComposerAssistantEvents.show_assistant;
        });
    };

    describe('ScribeToLumo on, user without access', () => {
        const setupWithoutAccess = ({
            openedAssistantStatus,
        }: { openedAssistantStatus?: OpenedAssistantStatus } = {}) => {
            return setup({
                user: userWithoutAccess,
                aiFlag: AI_ASSISTANT_ACCESS.SERVER_ONLY,
                openedAssistantStatus,
            });
        };

        it('does not open the sticky assistant on mount', async () => {
            await setupWithoutAccess();

            expect(openAssistant).not.toHaveBeenCalled();
        });

        it('shows no assistant toolbar even when the assistant is opened in the composer', async () => {
            const { container } = await setupWithoutAccess({
                openedAssistantStatus: OpenedAssistantStatus.COLLAPSED,
            });

            expect(container.querySelector('.composer-assistant-container')).toBeNull();
        });

        it('closes an expanded assistant when the user loses access mid-session', async () => {
            const { lumoIcon, container, store, findByText } = await setup({
                user: userWithAccess,
                aiFlag: AI_ASSISTANT_ACCESS.SERVER_ONLY,
                openedAssistantStatus: OpenedAssistantStatus.EXPANDED,
            });
            const composerMeta = container.querySelector('.composer-meta');
            expect(composerMeta).toHaveAttribute('inert');

            act(() => {
                store.dispatch(userFulfilled(userWithoutAccess));
            });

            await waitFor(() => {
                expect(composerMeta).not.toHaveAttribute('inert');
            });
            expect(lumoIcon).toHaveAttribute('aria-pressed', 'false');
            fireEvent.click(lumoIcon);
            expect(await findByText('Craft better emails with Lumo')).toBeInTheDocument();
        });

        it('opens the upsell on click, without the assistant or its telemetry', async () => {
            const { lumoIcon, findByText } = await setupWithoutAccess();

            fireEvent.click(lumoIcon);

            expect(await findByText('Craft better emails with Lumo')).toBeInTheDocument();
            expect(openAssistant).not.toHaveBeenCalled();
            expect(hasSentShowAssistantReport()).toBe(false);
        });

        it('opens the upsell, not the incompatible hardware modal, when set to run on device', async () => {
            const { lumoIcon, findByText, queryByText } = await setup({
                user: userWithoutAccess,
                aiFlag: AI_ASSISTANT_ACCESS.CLIENT_ONLY,
            });

            fireEvent.click(lumoIcon);

            expect(await findByText('Craft better emails with Lumo')).toBeInTheDocument();
            expect(queryByText(INCOMPATIBLE_HARDWARE_TEXT)).not.toBeInTheDocument();
            expect(initAssistant).not.toHaveBeenCalled();
        });

        it('reads "Get Lumo writing assistant" on hover', async () => {
            const { lumoIcon, findByText } = await setupWithoutAccess();

            await hover(lumoIcon);

            expect(await findByText('Get Lumo writing assistant')).toBeInTheDocument();
        });
    });

    describe('ScribeToLumo on, user with access', () => {
        it('opens the setup modal on first click and reads "Show Lumo writing assistant" on hover', async () => {
            const { lumoIcon, findByText } = await setup({ user: userWithAccess, aiFlag: AI_ASSISTANT_ACCESS.UNSET });

            await hover(lumoIcon);
            expect(await findByText('Show Lumo writing assistant')).toBeInTheDocument();

            fireEvent.click(lumoIcon);
            expect(await findByText('Set up Lumo writing assistant')).toBeInTheDocument();
        });
    });

    describe('ScribeToLumo off', () => {
        it('opens the assistant on click for a user without access', async () => {
            const { lumoIcon } = await setup({
                scribeToLumo: false,
                user: userWithoutAccess,
                aiFlag: AI_ASSISTANT_ACCESS.SERVER_ONLY,
            });
            openAssistant.mockClear();

            fireEvent.click(lumoIcon);

            expect(openAssistant).toHaveBeenCalledTimes(1);
            expect(hasSentShowAssistantReport()).toBe(true);
        });
    });
});
