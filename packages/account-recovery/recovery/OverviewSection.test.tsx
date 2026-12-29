import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router-dom';

import { render as renderComponent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { HasLockedData } from '@proton/account/inactiveKeys/actions';
import type { PromptProps } from '@proton/components/components/prompt/Prompt';
import type { TelemetryReport } from '@proton/shared/lib/api/telemetry';
import { TelemetryRecoverySettingsEvents as RecoveryEvent } from '@proton/shared/lib/api/telemetry';
import { APPS } from '@proton/shared/lib/constants';

import { OverviewSection } from './OverviewSection';
import type { ReactivateKeysEntryPoint } from './reactivateKeys/interface';

const render = (component: ReactElement, initialEntry = '/recovery') =>
    renderComponent(component, {
        wrapper: ({ children }) => <MemoryRouter initialEntries={[initialEntry]}>{children}</MemoryRouter>,
    });

const pending = () => new Promise<never>(() => {});

let mockInactiveKeys: unknown[] = [];
let mockHasDismissedRecoverDataCard: boolean | undefined = false;
let mockHasSentinelRecoveryRules = false;
let mockCheckHasLockedData = vi.fn((): Promise<HasLockedData> => Promise.resolve('no'));
let mockUserSettings = vi.fn((): Promise<unknown> => Promise.resolve({}));
let mockGetFeature = vi.fn((): Promise<unknown> => Promise.resolve({}));
const mockUpdateFeature = vi.fn<(value: boolean) => Promise<void>>();
const mockSendRecoveryEvent = vi.fn();

const bannerText = 'Some of your encrypted data is locked';
const countSent = (event: RecoveryEvent) => mockSendRecoveryEvent.mock.calls.filter(([sent]) => sent === event).length;

vi.mock('@proton/redux-shared-store/sharedProvider', () => ({
    useDispatch: () => (action: () => Promise<unknown>) => action(),
}));
vi.mock('@proton/account/inactiveKeys/actions', () => ({
    checkHasLockedDataThunk: () => () => mockCheckHasLockedData(),
}));
vi.mock('@proton/account/userSettings', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    userSettingsThunk: () => () => mockUserSettings(),
}));
vi.mock('@proton/account/inactiveKeys/hooks', () => ({ useInactiveKeys: () => mockInactiveKeys }));
vi.mock('@proton/account/recovery/sentinelHooks', () => ({
    useHasSentinelRecoveryRules: () => [{ hasSentinelRecoveryRules: mockHasSentinelRecoveryRules }, false],
}));
vi.mock('@proton/features/useFeature', () => ({
    default: () => ({
        feature: mockHasDismissedRecoverDataCard === undefined ? undefined : { Value: mockHasDismissedRecoverDataCard },
        get: mockGetFeature,
        update: mockUpdateFeature,
    }),
}));
vi.mock('@proton/components/hooks/useErrorHandler', () => ({
    useNotifyErrorHandler: () => vi.fn(),
}));
vi.mock('@proton/components/components/prompt/Prompt', () => ({
    default: ({ open, title, buttons }: PromptProps) => {
        const [confirmButton, cancelButton] = Array.isArray(buttons) ? buttons : [buttons];
        return open ? (
            <dialog open aria-label={typeof title === 'string' ? title : undefined}>
                {confirmButton}
                {cancelButton}
            </dialog>
        ) : null;
    },
}));
vi.mock('./RecoveryScoreBanner/RecoveryScoreBanner', () => ({
    default: ({ loading }: { loading?: boolean }) => <div>{loading ? 'Score banner skeleton' : 'Score banner'}</div>,
}));
vi.mock('./RecoveryScoreBanner/RecoveryScoreRow', () => ({
    default: () => <div>Score row</div>,
}));
vi.mock('./SentinelBanner/SentinelBanner', () => ({ default: () => <div>Sentinel banner</div> }));
vi.mock('./reactivateKeys/ReactivateKeysModal', () => ({
    default: ({
        open,
        onClose,
        entryPoint,
    }: {
        open: boolean;
        onClose: () => void;
        entryPoint?: ReactivateKeysEntryPoint;
    }) =>
        open ? (
            <dialog open aria-label="Recover data">
                {entryPoint}
                <button type="button" onClick={onClose}>
                    Close
                </button>
            </dialog>
        ) : null,
}));
vi.mock('@proton/app-context/useApi', () => ({ useApi: () => vi.fn() }));
vi.mock('@proton/app-context/useConfig', () => ({ useConfig: () => ({ APP_NAME: APPS.PROTONACCOUNT }) }));
vi.mock('@proton/shared/lib/helpers/metrics', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    sendTelemetryReport: ({ event, dimensions }: TelemetryReport) =>
        mockSendRecoveryEvent(event, dimensions?.locked_data),
}));

describe('OverviewSection', () => {
    beforeEach(() => {
        mockInactiveKeys = [];
        mockHasDismissedRecoverDataCard = false;
        mockHasSentinelRecoveryRules = false;
        mockCheckHasLockedData = vi.fn(() => Promise.resolve(mockInactiveKeys.length ? 'yes' : 'no'));
        mockUserSettings = vi.fn(() => Promise.resolve({}));
        mockGetFeature = vi.fn(() => Promise.resolve({}));
        mockUpdateFeature.mockReset().mockImplementation((value) => {
            mockHasDismissedRecoverDataCard = value;
            return Promise.resolve();
        });
        mockSendRecoveryEvent.mockClear();
    });

    const expectOnlySkeletonShown = () => {
        expect(screen.getByText('Score banner skeleton')).toBeInTheDocument();
        expect(screen.queryByText('Score banner')).not.toBeInTheDocument();
        expect(screen.queryByText('Score row')).not.toBeInTheDocument();
        expect(screen.queryByText('Sentinel banner')).not.toBeInTheDocument();
        expect(screen.queryByText(bannerText)).not.toBeInTheDocument();
    };

    it.each([
        ['keys', () => (mockCheckHasLockedData = vi.fn(pending))],
        ['user settings', () => (mockUserSettings = vi.fn(pending))],
        ['dismissed card flag', () => (mockGetFeature = vi.fn(pending))],
    ])(
        'holds the space with the score banner skeleton while the %s are loading, so the banners are not swapped afterwards',
        async (_, setLoading) => {
            mockInactiveKeys = [{}];
            setLoading();
            render(<OverviewSection />);

            // Let the settled thunks resolve, the pending one keeps the skeleton in place
            await waitFor(() => expect(mockGetFeature).toHaveBeenCalled());
            await Promise.resolve();
            expectOnlySkeletonShown();
            expect(countSent(RecoveryEvent.locked_data_banner_shown)).toBe(0);
        }
    );

    it('falls back to the full score banner without the locked data banner if the dismissed card flag fails to load', async () => {
        mockInactiveKeys = [{}];
        mockHasDismissedRecoverDataCard = undefined;
        mockGetFeature = vi.fn(() => Promise.reject(new Error('offline')));
        render(<OverviewSection />);

        expect(await screen.findByText('Score banner')).toBeInTheDocument();
        expect(screen.queryByText('Score row')).not.toBeInTheDocument();
        expect(screen.queryByText(bannerText)).not.toBeInTheDocument();
        expect(countSent(RecoveryEvent.locked_data_banner_shown)).toBe(0);
    });

    it('reports an unknown locked-data status and still shows the page if the keys fail to load', async () => {
        mockCheckHasLockedData = vi.fn(() => Promise.resolve('unknown'));
        render(<OverviewSection />);

        expect(await screen.findByText('Score banner')).toBeInTheDocument();
        expect(countSent(RecoveryEvent.recovery_overview_loaded)).toBe(1);
        expect(mockSendRecoveryEvent).toHaveBeenCalledWith(RecoveryEvent.recovery_overview_loaded, 'unknown');
    });

    it('shows the full score banner when no data is locked', async () => {
        render(<OverviewSection />);

        expect(await screen.findByText('Score banner')).toBeInTheDocument();
        expect(screen.queryByText(bannerText)).not.toBeInTheDocument();
        expect(screen.queryByText('Score row')).not.toBeInTheDocument();
        expect(countSent(RecoveryEvent.locked_data_banner_shown)).toBe(0);
        expect(countSent(RecoveryEvent.recovery_overview_loaded)).toBe(1);
        expect(mockSendRecoveryEvent).toHaveBeenCalledWith(RecoveryEvent.recovery_overview_loaded, 'no');
    });

    it('shows the locked data banner and a quieter score row when data is locked', async () => {
        mockInactiveKeys = [{}];
        render(<OverviewSection />);

        expect(await screen.findByText(bannerText)).toBeInTheDocument();
        expect(screen.getByText('Score row')).toBeInTheDocument();
        expect(screen.queryByText('Score banner')).not.toBeInTheDocument();
    });

    it('reports each event once per visit, and again on the next visit', async () => {
        const user = userEvent.setup();
        mockInactiveKeys = [{}];
        const visitAndRepeatActions = async () => {
            const { rerender, unmount } = render(<OverviewSection />);
            await screen.findByText(bannerText);
            for (let i = 0; i < 2; i++) {
                await user.click(screen.getByRole('button', { name: 'Unlock data' }));
                await user.click(screen.getByRole('button', { name: 'Close' }));
                await user.click(screen.getByRole('button', { name: "Don't show again" }));
                await user.click(screen.getByRole('button', { name: 'Cancel' }));
            }
            rerender(<OverviewSection />);
            unmount();
        };
        const visitEvents = [
            [RecoveryEvent.recovery_overview_loaded, 'yes'],
            [RecoveryEvent.locked_data_banner_shown, undefined],
            [RecoveryEvent.locked_data_banner_unlock_click, undefined],
            [RecoveryEvent.locked_data_banner_hide_click, undefined],
            [RecoveryEvent.dismissal_canceled, undefined],
        ];

        await visitAndRepeatActions();
        expect(mockSendRecoveryEvent.mock.calls).toEqual(visitEvents);

        await visitAndRepeatActions();
        expect(mockSendRecoveryEvent.mock.calls).toEqual([...visitEvents, ...visitEvents]);
    });

    it('measures locked data while the banner dismissal preference is still loading', async () => {
        mockInactiveKeys = [{}];
        mockGetFeature = vi.fn(pending);
        render(<OverviewSection />);

        await waitFor(() => expect(countSent(RecoveryEvent.recovery_overview_loaded)).toBe(1));
        expect(countSent(RecoveryEvent.locked_data_banner_shown)).toBe(0);
    });

    it('passes the source of each recovery modal opening to the modal', async () => {
        const user = userEvent.setup();
        mockInactiveKeys = [{}];
        render(<OverviewSection />, '/recovery?action=recover-data');

        expect(await screen.findByRole('dialog', { name: 'Recover data' })).toHaveTextContent('direct_link');
        expect(countSent(RecoveryEvent.locked_data_banner_unlock_click)).toBe(0);

        await user.click(screen.getByRole('button', { name: 'Close' }));
        expect(screen.queryByRole('dialog', { name: 'Recover data' })).not.toBeInTheDocument();
        await user.click(await screen.findByRole('button', { name: 'Unlock data' }));

        expect(screen.getByRole('dialog', { name: 'Recover data' })).toHaveTextContent('banner');
    });

    it('shows the full score banner once the locked data banner is dismissed', async () => {
        mockInactiveKeys = [{}];
        mockHasDismissedRecoverDataCard = true;
        render(<OverviewSection />);

        expect(await screen.findByText('Score banner')).toBeInTheDocument();
        expect(screen.queryByText(bannerText)).not.toBeInTheDocument();
        expect(countSent(RecoveryEvent.locked_data_banner_shown)).toBe(0);
        expect(countSent(RecoveryEvent.recovery_overview_loaded)).toBe(1);
        expect(mockSendRecoveryEvent).toHaveBeenCalledWith(RecoveryEvent.recovery_overview_loaded, 'yes');
    });

    it('reports the confirmed dismissal and hides the banner', async () => {
        const user = userEvent.setup();
        mockInactiveKeys = [{}];
        render(<OverviewSection />);

        await user.click(await screen.findByRole('button', { name: "Don't show again" }));
        const prompt = within(screen.getByRole('dialog', { name: "Don't show again?" }));
        await user.click(prompt.getByRole('button', { name: "Don't show again" }));

        expect(countSent(RecoveryEvent.dismissal_confirmed)).toBe(1);
        expect(countSent(RecoveryEvent.dismissal_canceled)).toBe(0);
        expect(screen.queryByText(bannerText)).not.toBeInTheDocument();
    });

    it('shows the Sentinel banner instead of the score for Sentinel users', async () => {
        mockHasSentinelRecoveryRules = true;
        mockInactiveKeys = [{}];
        render(<OverviewSection />);

        expect(await screen.findByText('Sentinel banner')).toBeInTheDocument();
        expect(screen.queryByText('Score row')).not.toBeInTheDocument();
        expect(screen.queryByText('Score banner')).not.toBeInTheDocument();
    });
});
