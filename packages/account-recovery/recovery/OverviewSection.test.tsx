import { render, screen, waitFor } from '@testing-library/react';

import { OverviewSection } from './OverviewSection';

const pending = () => new Promise<never>(() => {});

let mockInactiveKeys: unknown[] = [];
let mockHasDismissedRecoverDataCard: boolean | undefined = false;
let mockHasSentinelRecoveryRules = false;
let mockUserKeys = vi.fn((): Promise<unknown> => Promise.resolve([]));
let mockAddressesKeys = vi.fn((): Promise<unknown> => Promise.resolve([]));
let mockUserSettings = vi.fn((): Promise<unknown> => Promise.resolve({}));
let mockGetFeature = vi.fn((): Promise<unknown> => Promise.resolve({}));

vi.mock('@proton/redux-shared-store/sharedProvider', () => ({
    useDispatch: () => (action: () => Promise<unknown>) => action(),
}));
vi.mock('@proton/account/userKeys', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    userKeysThunk: () => () => mockUserKeys(),
}));
vi.mock('@proton/account/addressKeys', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    dispatchGetAllAddressesKeys: () => mockAddressesKeys(),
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
    }),
}));
vi.mock('@proton/components/hooks/useSearchParamsEffect', () => ({ default: () => {} }));
vi.mock('./RecoverDataBanner', () => ({ default: () => <div>Locked data banner</div> }));
vi.mock('./RecoveryScoreBanner/RecoveryScoreBanner', () => ({
    default: ({ loading }: { loading?: boolean }) => <div>{loading ? 'Score banner skeleton' : 'Score banner'}</div>,
}));
vi.mock('./RecoveryScoreBanner/RecoveryScoreRow', () => ({
    default: () => <div>Score row</div>,
}));
vi.mock('./SentinelBanner/SentinelBanner', () => ({ default: () => <div>Sentinel banner</div> }));

describe('OverviewSection', () => {
    beforeEach(() => {
        mockInactiveKeys = [];
        mockHasDismissedRecoverDataCard = false;
        mockHasSentinelRecoveryRules = false;
        mockUserKeys = vi.fn(() => Promise.resolve([]));
        mockAddressesKeys = vi.fn(() => Promise.resolve([]));
        mockUserSettings = vi.fn(() => Promise.resolve({}));
        mockGetFeature = vi.fn(() => Promise.resolve({}));
    });

    const expectOnlySkeletonShown = () => {
        expect(screen.getByText('Score banner skeleton')).toBeInTheDocument();
        expect(screen.queryByText('Score banner')).not.toBeInTheDocument();
        expect(screen.queryByText('Score row')).not.toBeInTheDocument();
        expect(screen.queryByText('Sentinel banner')).not.toBeInTheDocument();
        expect(screen.queryByText('Locked data banner')).not.toBeInTheDocument();
    };

    it.each([
        ['user keys', () => (mockUserKeys = vi.fn(pending))],
        ['address keys', () => (mockAddressesKeys = vi.fn(pending))],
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
        }
    );

    it('falls back to the full score banner without the locked data banner if the dismissed card flag fails to load', async () => {
        mockInactiveKeys = [{}];
        mockHasDismissedRecoverDataCard = undefined;
        mockGetFeature = vi.fn(() => Promise.reject(new Error('offline')));
        render(<OverviewSection />);

        expect(await screen.findByText('Score banner')).toBeInTheDocument();
        expect(screen.queryByText('Score row')).not.toBeInTheDocument();
        expect(screen.queryByText('Locked data banner')).not.toBeInTheDocument();
    });

    it('still shows the page if a key thunk fails', async () => {
        mockAddressesKeys = vi.fn(() => Promise.reject(new Error('offline')));
        render(<OverviewSection />);

        expect(await screen.findByText('Score banner')).toBeInTheDocument();
    });

    it('shows the full score banner when no data is locked', async () => {
        render(<OverviewSection />);

        expect(await screen.findByText('Score banner')).toBeInTheDocument();
        expect(screen.queryByText('Locked data banner')).not.toBeInTheDocument();
        expect(screen.queryByText('Score row')).not.toBeInTheDocument();
    });

    it('shows the locked data banner and a quieter score row when data is locked', async () => {
        mockInactiveKeys = [{}];
        render(<OverviewSection />);

        expect(await screen.findByText('Locked data banner')).toBeInTheDocument();
        expect(screen.getByText('Score row')).toBeInTheDocument();
        expect(screen.queryByText('Score banner')).not.toBeInTheDocument();
    });

    it('shows the full score banner once the locked data banner is dismissed', async () => {
        mockInactiveKeys = [{}];
        mockHasDismissedRecoverDataCard = true;
        render(<OverviewSection />);

        expect(await screen.findByText('Score banner')).toBeInTheDocument();
        expect(screen.queryByText('Locked data banner')).not.toBeInTheDocument();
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
