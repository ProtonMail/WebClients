import { act, fireEvent, screen } from '@testing-library/react';

import useDrawer from '@proton/components/hooks/drawer/useDrawer';
import useActiveBreakpoint from '@proton/components/hooks/useActiveBreakpoint';
import { mockDefaultBreakpoints } from '@proton/components/testing/mockUseActiveBreakpoint';
import { FeatureCode } from '@proton/features/interface';
import { featuresReducer } from '@proton/features/reducer';
import { getFeatureFlagsState } from '@proton/features/testing/features';
import { DRAWER_NATIVE_APPS } from '@proton/shared/lib/drawer/interfaces';
import { mockTracker } from '@proton/telemetry-tracker/testing';

import { addApiMock } from '../../../helpers/tests/api';
import { mailTestRender } from '../../../helpers/tests/render';
import useBYOEInboxCleanupConfirm from '../../../hooks/useBYOEInboxCleanupConfirm';
import useFinishedBYOEImportSenders from '../../../hooks/useFinishedBYOEImportSenders';
import { selectAliasSpotlightDue } from '../../../store/layout/layoutSliceSelectors';
import { BYOEInboxCleanup } from './BYOEInboxCleanup';
import type { BYOEInboxCleanupOutcome } from './interface';
import { generateSubscriptionList } from './testData';

vi.mock('../../../hooks/useBYOEInboxCleanupConfirm', () => ({ __esModule: true, default: vi.fn() }));
vi.mock('@proton/components/hooks/useActiveBreakpoint', () => ({ __esModule: true, default: vi.fn() }));
vi.mock('@proton/components/hooks/drawer/useDrawer', async (importOriginal) => ({
    ...(await importOriginal<Record<string, unknown>>()),
    default: vi.fn(),
}));
const INTRODUCTION_VALUE_URL = `core/v4/features/${FeatureCode.NewsletterSubscriptionViewOnboarding}/value`;
const TITLE = 'Your Gmail newsletters, now easier to manage';
const SUCCESS_TITLE = 'Your inbox just got lighter';

const senders = generateSubscriptionList(2);

interface RenderOptions {
    introductionSeen?: boolean;
    /** `BYOEInboxCleanupAliasSpotlight`: true until the alias spotlight has shown */
    aliasSpotlightNotShown?: boolean;
}

const render = (ui = <BYOEInboxCleanup />, { introductionSeen, aliasSpotlightNotShown = true }: RenderOptions = {}) => {
    const flags: Parameters<typeof getFeatureFlagsState>[0] = [
        [FeatureCode.BYOEInboxCleanupAliasSpotlight, aliasSpotlightNotShown],
    ];
    if (introductionSeen !== undefined) {
        flags.push([FeatureCode.NewsletterSubscriptionViewOnboarding, introductionSeen]);
    }
    return mailTestRender(ui, { preloadedState: { features: getFeatureFlagsState(flags) } as any });
};

const finishClosing = () => {
    const closingModal = document.querySelector('.modal-two--out');
    if (closingModal) {
        // Mail's jsdom has no AnimationEvent, so fireEvent.animationEnd would drop the animation name
        const event = new Event('animationend', { bubbles: true });
        Object.assign(event, { animationName: 'anime-modal-two-out' });
        fireEvent(closingModal, event);
    }
};

interface DrawerOptions {
    showDrawerSidebar?: boolean;
    appInView?: DRAWER_NATIVE_APPS;
}

const mockDrawer = ({ showDrawerSidebar = true, appInView }: DrawerOptions = {}) => {
    vi.mocked(useDrawer).mockReturnValue({ showDrawerSidebar, appInView } as unknown as ReturnType<typeof useDrawer>);
};

const mockScreen = (small: boolean) => {
    vi.mocked(useActiveBreakpoint).mockReturnValue({
        ...mockDefaultBreakpoints,
        viewportWidth: { ...mockDefaultBreakpoints.viewportWidth, '<=small': small },
    });
};

const mockConfirm = (...outcomes: BYOEInboxCleanupOutcome[]) => {
    const confirm = vi.fn();
    outcomes.forEach((outcome) => {
        confirm.mockResolvedValueOnce(outcome);
    });
    vi.mocked(useBYOEInboxCleanupConfirm).mockReturnValue(confirm);
};

const pressUnsubscribe = async () => {
    await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /^Unsubscribe from/ }));
    });
};

const closeSuccessWindow = () => {
    fireEvent.click(screen.getByRole('button', { name: 'Go to my mailing lists' }));
    finishClosing();
};

describe('BYOEInboxCleanup', () => {
    beforeEach(() => {
        vi.mocked(useFinishedBYOEImportSenders).mockReset();
        mockDrawer();
        mockScreen(false);
    });

    it('opens the window once the senders are ready', async () => {
        vi.mocked(useFinishedBYOEImportSenders).mockReturnValue(senders);
        await render(undefined, { introductionSeen: true });

        expect(await screen.findByRole('heading', { name: TITLE })).toBeInTheDocument();
    });

    it("doesn't open the window while there are no senders", async () => {
        vi.mocked(useFinishedBYOEImportSenders).mockReturnValue(undefined);
        await render(undefined, { introductionSeen: true });

        expect(screen.queryByRole('heading', { name: TITLE })).not.toBeInTheDocument();
    });

    it("after Skip it doesn't reopen on the next render", async () => {
        vi.mocked(useFinishedBYOEImportSenders).mockReturnValue(senders);
        const { rerender } = await render(undefined, { introductionSeen: true });
        await screen.findByRole('heading', { name: TITLE });

        fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
        finishClosing();
        await rerender(<BYOEInboxCleanup />);

        expect(screen.queryByRole('heading', { name: TITLE })).not.toBeInTheDocument();
    });

    it('when the cleanup window closes with senders unsubscribed, the success window opens with them and stays open once the cleanup window has gone', async () => {
        vi.mocked(useFinishedBYOEImportSenders).mockReturnValue(senders);
        vi.mocked(useBYOEInboxCleanupConfirm).mockReturnValue(
            vi.fn(() => {
                return Promise.resolve({ allDone: false, unsubscribed: senders.slice(0, 1) });
            })
        );
        await render(undefined, { introductionSeen: true });
        await screen.findByRole('heading', { name: TITLE });

        fireEvent.click(screen.getByRole('checkbox', { name: 'Select all' }));
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: /^Unsubscribe from/ }));
        });
        fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
        finishClosing();

        expect(screen.queryByRole('heading', { name: TITLE })).not.toBeInTheDocument();
        expect(screen.getByRole('heading', { name: SUCCESS_TITLE })).toBeInTheDocument();
        expect(screen.getByText(new RegExp(`You've unsubscribed from ${senders[0].Name}\\.`))).toBeInTheDocument();
    });

    describe('the alias spotlight after the success window', () => {
        const openCleanupWindow = async ({ aliasSpotlightNotShown = true } = {}) => {
            vi.mocked(useFinishedBYOEImportSenders).mockReturnValue(senders);
            const view = await render(undefined, { introductionSeen: true, aliasSpotlightNotShown });
            await screen.findByRole('heading', { name: TITLE });
            fireEvent.click(screen.getByRole('checkbox', { name: 'Select all' }));
            return view;
        };

        it('is set due when the success window closes after every ticked sender was unsubscribed', async () => {
            mockConfirm({ allDone: true, unsubscribed: senders });
            const { store } = await openCleanupWindow();

            await pressUnsubscribe();
            finishClosing();
            await screen.findByRole('heading', { name: SUCCESS_TITLE });

            expect(selectAliasSpotlightDue(store.getState())).toBe(false);

            closeSuccessWindow();

            expect(selectAliasSpotlightDue(store.getState())).toBe(true);
        });

        it('is set due after a retry that finishes the senders that failed the first time', async () => {
            mockConfirm(
                { allDone: false, unsubscribed: senders.slice(0, 1) },
                { allDone: true, unsubscribed: senders }
            );
            const { store } = await openCleanupWindow();

            await pressUnsubscribe();
            await pressUnsubscribe();
            finishClosing();
            await screen.findByRole('heading', { name: SUCCESS_TITLE });
            closeSuccessWindow();

            expect(selectAliasSpotlightDue(store.getState())).toBe(true);
        });

        it("isn't set once it has already shown, even after another full cleanup", async () => {
            mockConfirm({ allDone: true, unsubscribed: senders });
            const { store } = await openCleanupWindow({ aliasSpotlightNotShown: false });

            await pressUnsubscribe();
            finishClosing();
            await screen.findByRole('heading', { name: SUCCESS_TITLE });
            closeSuccessWindow();

            expect(selectAliasSpotlightDue(store.getState())).toBe(false);
        });

        it("isn't set when the cleanup window was closed after some senders failed", async () => {
            mockConfirm({ allDone: false, unsubscribed: senders.slice(0, 1) });
            const { store } = await openCleanupWindow();

            await pressUnsubscribe();
            fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
            finishClosing();
            await screen.findByRole('heading', { name: SUCCESS_TITLE });
            closeSuccessWindow();

            expect(selectAliasSpotlightDue(store.getState())).toBe(false);
        });

        it("isn't set when Security center is already open", async () => {
            mockDrawer({ appInView: DRAWER_NATIVE_APPS.SECURITY_CENTER });
            mockConfirm({ allDone: true, unsubscribed: senders });
            const { store } = await openCleanupWindow();

            await pressUnsubscribe();
            finishClosing();
            await screen.findByRole('heading', { name: SUCCESS_TITLE });
            closeSuccessWindow();

            expect(selectAliasSpotlightDue(store.getState())).toBe(false);
        });

        it('is set when another drawer app is open', async () => {
            mockDrawer({ appInView: DRAWER_NATIVE_APPS.CONTACTS });
            mockConfirm({ allDone: true, unsubscribed: senders });
            const { store } = await openCleanupWindow();

            await pressUnsubscribe();
            finishClosing();
            await screen.findByRole('heading', { name: SUCCESS_TITLE });
            closeSuccessWindow();

            expect(selectAliasSpotlightDue(store.getState())).toBe(true);
        });

        it("isn't set on a small screen, where it can't render", async () => {
            mockScreen(true);
            mockConfirm({ allDone: true, unsubscribed: senders });
            const { store } = await openCleanupWindow();

            await pressUnsubscribe();
            finishClosing();
            await screen.findByRole('heading', { name: SUCCESS_TITLE });
            closeSuccessWindow();

            expect(selectAliasSpotlightDue(store.getState())).toBe(false);
        });

        it("isn't set when the side panel is hidden", async () => {
            mockDrawer({ showDrawerSidebar: false });
            mockConfirm({ allDone: true, unsubscribed: senders });
            const { store } = await openCleanupWindow();

            await pressUnsubscribe();
            finishClosing();
            await screen.findByRole('heading', { name: SUCCESS_TITLE });
            closeSuccessWindow();

            expect(selectAliasSpotlightDue(store.getState())).toBe(false);
        });
    });

    describe('in place of the introduction window', () => {
        const getIntroductionSeen = (store: Awaited<ReturnType<typeof render>>['store']) => {
            return store.getState().features[FeatureCode.NewsletterSubscriptionViewOnboarding]?.value.Value;
        };

        const mockIntroductionWrite = () => {
            const put = vi.fn(() => {
                return {};
            });
            addApiMock(INTRODUCTION_VALUE_URL, put, 'put');
            return put;
        };

        it('asks for the senders straight away, before the introduction has been seen', async () => {
            await render(undefined, { introductionSeen: false });

            expect(vi.mocked(useFinishedBYOEImportSenders).mock.lastCall).toEqual([
                FeatureCode.BYOEInboxCleanupModal,
                true,
            ]);
        });

        it('marks the introduction seen when the window opens', async () => {
            vi.mocked(useFinishedBYOEImportSenders).mockReturnValue(senders);
            const { store } = await render(undefined, { introductionSeen: false });
            await screen.findByRole('heading', { name: TITLE });

            expect(getIntroductionSeen(store)).toBe(true);
        });

        it("doesn't mark the introduction seen while there are no senders", async () => {
            vi.mocked(useFinishedBYOEImportSenders).mockReturnValue(undefined);
            const { store } = await render(undefined, { introductionSeen: false });

            expect(getIntroductionSeen(store)).toBe(false);
        });

        it("doesn't write the introduction when it's already been seen", async () => {
            const put = mockIntroductionWrite();
            vi.mocked(useFinishedBYOEImportSenders).mockReturnValue(senders);
            await render(undefined, { introductionSeen: true });
            await screen.findByRole('heading', { name: TITLE });

            expect(put).not.toHaveBeenCalled();
        });

        it("opens and writes once, even if the introduction's value changes afterwards", async () => {
            const put = mockIntroductionWrite();
            vi.mocked(useFinishedBYOEImportSenders).mockReturnValue(senders);
            const { store, rerender } = await render(undefined, { introductionSeen: false });
            await screen.findByRole('heading', { name: TITLE });
            fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
            finishClosing();

            // As a failed write's rollback does
            act(() => {
                store.dispatch(
                    featuresReducer.actions['update/pending']({
                        code: FeatureCode.NewsletterSubscriptionViewOnboarding,
                        featureValue: false,
                    })
                );
            });
            await rerender(<BYOEInboxCleanup />);

            expect(put).toHaveBeenCalledTimes(1);
            expect(screen.queryByRole('heading', { name: TITLE })).not.toBeInTheDocument();
        });
    });

    it("a window that throws while rendering renders nothing and doesn't break the view", async () => {
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
        // Senders the window can't read make it throw while rendering
        vi.mocked(useFinishedBYOEImportSenders).mockReturnValue({} as any);

        await render(
            <>
                <BYOEInboxCleanup />
                <p>Mailing lists</p>
            </>,
            { introductionSeen: true }
        );

        expect(screen.getByText('Mailing lists')).toBeInTheDocument();
        expect(screen.queryByRole('heading', { name: TITLE })).not.toBeInTheDocument();
        consoleError.mockRestore();
    });

    describe('usage telemetry for the success window', () => {
        let tracked: ReturnType<typeof mockTracker>;

        const reportsOf = (event: string) => {
            return tracked.reports.filter((report) => {
                return report.event === event;
            });
        };

        beforeEach(() => {
            tracked = mockTracker();
            vi.mocked(useFinishedBYOEImportSenders).mockReturnValue(senders);
        });

        afterEach(() => {
            tracked.restore();
        });

        it('records it being shown once, with every sender unsubscribed in the window across presses', async () => {
            mockConfirm(
                { allDone: false, unsubscribed: senders.slice(0, 1) },
                { allDone: true, unsubscribed: senders }
            );
            await render(undefined, { introductionSeen: true });
            await screen.findByRole('heading', { name: TITLE });
            fireEvent.click(screen.getByRole('checkbox', { name: 'Select all' }));

            await pressUnsubscribe();
            await pressUnsubscribe();
            finishClosing();
            await screen.findByRole('heading', { name: SUCCESS_TITLE });

            expect(reportsOf('success_shown').map(({ values }) => values)).toEqual([{ unsubscribed: senders.length }]);
        });
    });
});
