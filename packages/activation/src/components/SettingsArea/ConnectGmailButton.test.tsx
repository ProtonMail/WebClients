import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { type MockedFunction, vi } from 'vitest';

import { useAddresses } from '@proton/account/addresses/hooks';
import { buildAddress } from '@proton/account/testing/buildAddress';
import { useUser } from '@proton/account/user/hooks';
import { MAX_SYNC_FREE_USER, MAX_SYNC_PAID_USER } from '@proton/byoe/src/constants';
import ModalsProvider from '@proton/components/containers/modals/Provider';
import { PRODUCT_BIT } from '@proton/shared/lib/constants';
import type { Address } from '@proton/shared/lib/interfaces/Address';
import { useFlag } from '@proton/unleash/useFlag';

import { useBYOEConnectFlow } from '../../byoe/useBYOEConnectFlow';
import { useBYOEConnectSession } from '../../byoe/useBYOEConnectSession';
import { useConnectBYOEAddress } from '../../byoe/useConnectBYOEAddress';
import useBYOEAddressesCounts from '../../hooks/useBYOEAddressesCounts';
import useMarkBYOEInboxCleanupDue from '../../hooks/useMarkBYOEInboxCleanupDue';
import { type BYOE_PROVIDER, EASY_SWITCH_SOURCES, OAUTH_PROVIDER, TIME_PERIOD } from '../../interface';
import type { Sync } from '../../logic/sync/sync.interface';
import { trackAccountImportBYOEAuthenticated, trackAccountImportBYOEError } from '../../telemetry/accountImportFlow';
import ConnectGmailButton from './ConnectGmailButton';

vi.mock('@proton/app-context/useConfig', () => ({
    useConfig: () => ({
        APP_NAME: 'proton-mail',
    }),
}));

vi.mock('@proton/account/user/hooks');
const mockUseUser = useUser as MockedFunction<any>;

vi.mock('@proton/account/addresses/hooks');
const mockUseAddresses = useAddresses as MockedFunction<any>;

vi.mock('../../byoe/useConnectBYOEAddress');
const mockUseConnectBYOEAddress = useConnectBYOEAddress as MockedFunction<any>;

vi.mock('../../telemetry/accountImportFlow', async (importOriginal) => ({
    ...(await importOriginal<Record<string, unknown>>()),
    trackAccountImportBYOEAuthenticated: vi.fn(),
    trackAccountImportBYOEError: vi.fn(),
}));

vi.mock('../../hooks/useMarkBYOEInboxCleanupDue');
const mockUseMarkBYOEInboxCleanupDue = useMarkBYOEInboxCleanupDue as MockedFunction<any>;

const mockConnectBYOEAddress = vi.fn<ReturnType<typeof useConnectBYOEAddress>['connectBYOEAddress']>();
const mockClaimBYOEAddress = vi.fn();
const mockMarkInboxCleanupDue = vi.fn();
const mockCreateNotification = vi.fn();
const mockEasySwitchDispatch = vi.fn();
let syncModalProps: any;

vi.mock('../../hooks/useBYOEAddressesCounts');
const mockUseBYOEAddressesCount = useBYOEAddressesCounts as MockedFunction<any>;

vi.mock('../../logic/store', () => ({
    useEasySwitchDispatch: () => mockEasySwitchDispatch,
}));

// mocking modals because they contain too many hooks
vi.mock('../Modals/GmailSyncModal/GmailSyncModal', () => ({
    __esModule: true,
    default: (props: any) => {
        syncModalProps = props;
        return <div data-testid="GmailSyncModal" />;
    },
}));

vi.mock('../../byoe/freeTrial/FreeTrialFlow', () => ({
    FreeTrialFlow: () => <div data-testid="FreeTrialFlow" />,
}));

vi.mock('@proton/components/components/upsell/UpsellModal/UpsellModal', () => ({
    __esModule: true,
    default: (props: any) => <div data-testid="UpsellModal" {...props} />,
}));

vi.mock('@proton/byoe/src/hooks/useBYOEFeatureStatus', () => ({
    __esModule: true,
    default: () => {
        return [true, false] as const;
    },
}));

vi.mock('@proton/unleash/useFlag', () => ({
    useFlag: vi.fn(),
}));

const mockApi = vi.fn();
vi.mock('@proton/app-context/useApi', () => ({
    useApi: () => mockApi,
}));

vi.mock('@proton/app-context/useNotifications', () => ({
    useNotifications: () => ({
        createNotification: mockCreateNotification,
    }),
}));

const mockUseFlag = useFlag as MockedFunction<any>;

describe('ConnectGmailButton', () => {
    beforeEach(() => {
        mockUseFlag.mockReturnValue(false);
        mockApi.mockReset();
        mockApi.mockResolvedValue({ Eligible: true });
        mockUseUser.mockReturnValue([{}, false]);
        mockUseAddresses.mockReturnValue([[], false]);
        vi.clearAllMocks();
        mockUseConnectBYOEAddress.mockReturnValue({
            connectBYOEAddress: mockConnectBYOEAddress,
            claimBYOEAddress: mockClaimBYOEAddress,
            connectBYOEAddressWithCode: vi.fn(),
        });
        mockUseMarkBYOEInboxCleanupDue.mockReturnValue(mockMarkInboxCleanupDue);
        mockUseBYOEAddressesCount.mockReturnValue({
            isLoadingAddressesCount: false,
            byoeAddresses: [],
            activeBYOEAddresses: [],
            addressesOrSyncs: [],
            forwardingList: [],
            byoeAddressesAvailableCount: 1,
            maxBYOEAddresses: 0,
        });
    });

    it('should render the button with default text', () => {
        render(<ConnectGmailButton source={EASY_SWITCH_SOURCES.ACCOUNT_WEB_SETTINGS} />);
        expect(screen.getByTestId('ProviderButton:googleCardForward')).toHaveTextContent(
            'Set up auto-forwarding from Gmail'
        );
    });

    it('should not set up the connection until the button is clicked', async () => {
        render(
            <ModalsProvider>
                <ConnectGmailButton source={EASY_SWITCH_SOURCES.ACCOUNT_WEB_SETTINGS} />
                <ConnectGmailButton source={EASY_SWITCH_SOURCES.ACCOUNT_WEB_SETTINGS} />
            </ModalsProvider>
        );

        expect(mockUseConnectBYOEAddress).not.toHaveBeenCalled();
        expect(mockUseMarkBYOEInboxCleanupDue).not.toHaveBeenCalled();

        fireEvent.click(screen.getAllByTestId('ProviderButton:googleCardForward')[0]);

        await waitFor(() => expect(mockUseConnectBYOEAddress).toHaveBeenCalled());
    });

    it('should render a disabled button if user is loading', () => {
        mockUseUser.mockReturnValue([{}, true]);
        render(<ConnectGmailButton showIcon source={EASY_SWITCH_SOURCES.ACCOUNT_WEB_SETTINGS} />);
        expect(screen.getByTestId('ProviderButton:googleCardForward')).toBeDisabled();
    });

    it('should render a disabled button if feature is in maintenance', () => {
        mockUseUser.mockReturnValue([{}, false]);
        mockUseFlag.mockImplementation((flag: string) => flag === 'MaintenanceImporter');
        render(<ConnectGmailButton showIcon source={EASY_SWITCH_SOURCES.ACCOUNT_WEB_SETTINGS} />);
        expect(screen.getByTestId('ProviderButton:googleCardForward')).toBeDisabled();
    });

    it('should open sync modal when clicked and user has quota left', async () => {
        mockUseUser.mockReturnValue([{}, false]);
        render(
            <ModalsProvider>
                <ConnectGmailButton showIcon source={EASY_SWITCH_SOURCES.ACCOUNT_WEB_SETTINGS} />
            </ModalsProvider>
        );
        fireEvent.click(screen.getByTestId('ProviderButton:googleCardForward'));
        expect(await screen.findByTestId('GmailSyncModal')).toBeInTheDocument();
        expect(mockApi).not.toHaveBeenCalled();
    });

    it('should open the free trial flow instead of the sync modal when the user is eligible', async () => {
        mockUseFlag.mockImplementation((flag: string) => flag === 'BYOEFreeTrial');
        render(
            <ModalsProvider>
                <ConnectGmailButton showIcon source={EASY_SWITCH_SOURCES.ACCOUNT_WEB_SETTINGS} />
            </ModalsProvider>
        );
        await waitFor(() => expect(screen.getByTestId('ProviderButton:googleCardForward')).toBeEnabled());
        fireEvent.click(screen.getByTestId('ProviderButton:googleCardForward'));

        expect(await screen.findByTestId('FreeTrialFlow')).toBeInTheDocument();
        expect(screen.queryByTestId('GmailSyncModal')).toBeNull();
    });

    it('should block the button until the trial eligibility is known', async () => {
        mockUseFlag.mockImplementation((flag: string) => flag === 'BYOEFreeTrial');
        let answer: (value: { Eligible: boolean }) => void = () => {};
        mockApi.mockReturnValue(new Promise((resolve) => (answer = resolve)));
        render(
            <ModalsProvider>
                <ConnectGmailButton showIcon source={EASY_SWITCH_SOURCES.ACCOUNT_WEB_SETTINGS} />
            </ModalsProvider>
        );

        const button = screen.getByTestId('ProviderButton:googleCardForward');
        expect(button).toBeEnabled();
        expect(mockApi).not.toHaveBeenCalled();
        fireEvent.click(button);
        expect(button).toBeDisabled();
        expect(screen.queryByTestId('FreeTrialFlow')).not.toBeInTheDocument();

        await act(async () => answer({ Eligible: true }));

        expect(button).toBeEnabled();
        expect(await screen.findByTestId('FreeTrialFlow')).toBeInTheDocument();
    });

    it('checks again for the next connection without remounting the button', async () => {
        mockUseFlag.mockImplementation((flag: string) => flag === 'BYOEFreeTrial');
        mockApi.mockResolvedValueOnce({ Eligible: true }).mockResolvedValueOnce({ Eligible: false });
        const { result } = renderHook(() => useBYOEConnectFlow({}));

        await act(() => result.current.handleAddForwarding());
        expect(result.current.request).toEqual({ type: 'connect', offerFreeTrial: true });

        act(() => result.current.clearRequest());
        await act(() => result.current.handleAddForwarding());

        expect(result.current.request).toEqual({ type: 'connect', offerFreeTrial: false });
        expect(mockApi).toHaveBeenCalledTimes(2);
    });

    it.each([
        { name: 'is not eligible', mock: () => mockApi.mockResolvedValue({ Eligible: false }) },
        { name: 'cannot be checked', mock: () => mockApi.mockRejectedValue(new Error('network')) },
    ])('should open the sync modal when the user $name for the free trial', async ({ mock }) => {
        mockUseFlag.mockImplementation((flag: string) => flag === 'BYOEFreeTrial');
        mock();
        render(
            <ModalsProvider>
                <ConnectGmailButton showIcon source={EASY_SWITCH_SOURCES.ACCOUNT_WEB_SETTINGS} />
            </ModalsProvider>
        );
        await waitFor(() => expect(screen.getByTestId('ProviderButton:googleCardForward')).toBeEnabled());
        fireEvent.click(screen.getByTestId('ProviderButton:googleCardForward'));

        await screen.findByTestId('GmailSyncModal');
        expect(screen.queryByTestId('FreeTrialFlow')).toBeNull();
    });

    it('should open the sync modal without the free trial when the free trial flag is off', async () => {
        render(
            <ModalsProvider>
                <ConnectGmailButton showIcon source={EASY_SWITCH_SOURCES.ACCOUNT_WEB_SETTINGS} />
            </ModalsProvider>
        );
        fireEvent.click(screen.getByTestId('ProviderButton:googleCardForward'));
        await screen.findByTestId('GmailSyncModal');
        expect(screen.queryByTestId('FreeTrialFlow')).toBeNull();
    });

    it('should open upsell modal when user is free and has a byoe', async () => {
        mockUseUser.mockReturnValue([{}, false]);
        mockUseBYOEAddressesCount.mockReturnValue({
            isLoadingAddressesCount: false,
            byoeAddresses: [],
            activeBYOEAddresses: [{ Email: 'test@gmail.com' } as Address],
            addressesOrSyncs: [{ id: 'syncID' } as Sync],
            forwardingList: [],
            byoeAddressesAvailableCount: 0,
            maxBYOEAddresses: MAX_SYNC_FREE_USER,
        });
        render(
            <ModalsProvider>
                <ConnectGmailButton showIcon source={EASY_SWITCH_SOURCES.ACCOUNT_WEB_SETTINGS} />
            </ModalsProvider>
        );
        fireEvent.click(screen.getByTestId('ProviderButton:googleCardForward'));
        expect(await screen.findByTestId('UpsellModal')).toBeInTheDocument();
    });

    it('should open conversion modal when user is free and has a sync', async () => {
        mockUseUser.mockReturnValue([{}, false]);
        mockUseBYOEAddressesCount.mockReturnValue({
            isLoadingAddressesCount: false,
            byoeAddresses: [],
            activeBYOEAddresses: [],
            addressesOrSyncs: [{ id: 'syncID' } as Sync],
            forwardingList: [{ id: 'syncID' } as Sync],
            byoeAddressesAvailableCount: 1,
            maxBYOEAddresses: MAX_SYNC_FREE_USER,
        });
        render(
            <ModalsProvider>
                <ConnectGmailButton showIcon source={EASY_SWITCH_SOURCES.ACCOUNT_WEB_SETTINGS} />
            </ModalsProvider>
        );
        fireEvent.click(screen.getByTestId('ProviderButton:googleCardForward'));
        expect(await screen.findByTestId('converstionModal')).toBeInTheDocument();
    });

    it('should open limit modal when paid user has reached byoe limit', async () => {
        mockUseUser.mockReturnValue([{ Subscribed: PRODUCT_BIT.MAIL, Flags: { 'has-a-byoe-address': true } }, false]);
        mockUseBYOEAddressesCount.mockReturnValue({
            isLoadingAddressesCount: false,
            byoeAddresses: [],
            activeBYOEAddresses: [
                { Email: 'test@gmail.com' } as Address,
                { Email: 'test2@gmail.com' } as Address,
                { Email: 'test3@gmail.com' } as Address,
            ],
            addressesOrSyncs: [{ id: 'syncID1' } as Sync, { id: 'syncID2' } as Sync, { id: 'syncID3' } as Sync],
            forwardingList: [],
            byoeAddressesAvailableCount: 0,
            maxBYOEAddresses: MAX_SYNC_PAID_USER,
        });
        render(
            <ModalsProvider>
                <ConnectGmailButton showIcon source={EASY_SWITCH_SOURCES.ACCOUNT_WEB_SETTINGS} />
            </ModalsProvider>
        );
        fireEvent.click(screen.getByTestId('ProviderButton:googleCardForward'));
        await screen.findByText('Limit reached');
    });

    it('should open conversion modal when paid user has reached sync limit', async () => {
        mockUseUser.mockReturnValue([{ Subscribed: PRODUCT_BIT.MAIL, Flags: { 'has-a-byoe-address': true } }, false]);
        mockUseBYOEAddressesCount.mockReturnValue({
            isLoadingAddressesCount: false,
            byoeAddresses: [],
            activeBYOEAddresses: [],
            addressesOrSyncs: [{ id: 'syncID1' } as Sync, { id: 'syncID2' } as Sync, { id: 'syncID3' } as Sync],
            forwardingList: [{ id: 'syncID1' } as Sync, { id: 'syncID2' } as Sync, { id: 'syncID3' } as Sync],
            byoeAddressesAvailableCount: 0,
            maxBYOEAddresses: MAX_SYNC_PAID_USER,
        });
        render(
            <ModalsProvider>
                <ConnectGmailButton showIcon source={EASY_SWITCH_SOURCES.ACCOUNT_WEB_SETTINGS} />
            </ModalsProvider>
        );
        fireEvent.click(screen.getByTestId('ProviderButton:googleCardForward'));
        expect(await screen.findByTestId('converstionModal')).toBeInTheDocument();
    });

    it('should show the remove forwarding modal from the conversion modal when a paid user has too many addresses', async () => {
        mockUseUser.mockReturnValue([{ Subscribed: PRODUCT_BIT.MAIL, Flags: { 'has-a-byoe-address': true } }, false]);
        mockUseBYOEAddressesCount.mockReturnValue({
            isLoadingAddressesCount: false,
            byoeAddresses: [],
            activeBYOEAddresses: [],
            addressesOrSyncs: [{ id: 'syncID1' } as Sync, { id: 'syncID2' } as Sync, { id: 'syncID3' } as Sync],
            forwardingList: [{ id: 'syncID1', account: 'me@gmail.com' } as Sync],
            byoeAddressesAvailableCount: 0,
            maxBYOEAddresses: MAX_SYNC_PAID_USER,
        });
        render(
            <ModalsProvider>
                <ConnectGmailButton showIcon source={EASY_SWITCH_SOURCES.ACCOUNT_WEB_SETTINGS} />
            </ModalsProvider>
        );
        fireEvent.click(screen.getByTestId('ProviderButton:googleCardForward'));
        fireEvent.click(await screen.findByText('Or use a different Gmail address'));

        expect(await screen.findByText('Remove forwarding address')).toBeInTheDocument();
    });

    it('should open the sync modal again on a second click while a connection the user left is still running', async () => {
        mockUseUser.mockReturnValue([{}, false]);
        mockConnectBYOEAddress.mockReturnValue(new Promise(() => {}));
        render(
            <ModalsProvider>
                <ConnectGmailButton source={EASY_SWITCH_SOURCES.ACCOUNT_WEB_SETTINGS} />
            </ModalsProvider>
        );
        fireEvent.click(screen.getByTestId('ProviderButton:googleCardForward'));
        await screen.findByTestId('GmailSyncModal');

        // The user closes the modal while the connection is still running
        act(() => {
            void syncModalProps.onBYOECallback({
                hasError: false,
                importEmails: true,
                token: { Account: 'me@gmail.com' },
            });
        });
        act(() => syncModalProps.onClose());
        act(() => syncModalProps.onExit());
        expect(screen.queryByTestId('GmailSyncModal')).not.toBeInTheDocument();

        fireEvent.click(screen.getByTestId('ProviderButton:googleCardForward'));

        expect(await screen.findByTestId('GmailSyncModal')).toBeInTheDocument();
    });

    it.each<[string, BYOE_PROVIDER]>([
        ['google', OAUTH_PROVIDER.GOOGLE],
        ['outlook', OAUTH_PROVIDER.OUTLOOK],
    ])('should report %s in the authentication telemetry', async (telemetryProvider, provider) => {
        mockConnectBYOEAddress.mockResolvedValue({
            status: 'failure',
            reason: { type: 'already-added', addressID: 'existing-address' },
        });
        // Each new request object opens a modal: it has to be the same one on every render
        const request = { type: 'connect' } as const;
        const { result } = renderHook(() =>
            useBYOEConnectSession({
                source: EASY_SWITCH_SOURCES.ACCOUNT_WEB_SETTINGS,
                provider,
                hasAccessToBYOE: true,
                request,
                onFinished: vi.fn(),
            })
        );

        await act(() =>
            result.current.handleBYOEWithImportCallback({
                hasError: false,
                importEmails: true,
                importPeriod: TIME_PERIOD.BIG_BANG,
                token: { Account: 'me@outlook.com' } as any,
            })
        );
        await act(() =>
            result.current.handleBYOEWithImportCallback({
                hasError: true,
                importEmails: true,
                importPeriod: TIME_PERIOD.BIG_BANG,
            })
        );

        expect(trackAccountImportBYOEAuthenticated).toHaveBeenCalledWith({ provider: telemetryProvider });
        expect(trackAccountImportBYOEError).toHaveBeenCalledWith({
            errorStep: 'authentication',
            provider: telemetryProvider,
        });
    });

    describe('BYOE connection', () => {
        const openSyncModal = async () => {
            mockUseUser.mockReturnValue([{}, false]);
            render(
                <ModalsProvider>
                    <ConnectGmailButton source={EASY_SWITCH_SOURCES.ACCOUNT_WEB_SETTINGS} />
                </ModalsProvider>
            );
            fireEvent.click(screen.getByTestId('ProviderButton:googleCardForward'));
            await screen.findByTestId('GmailSyncModal');
        };

        const token = { Account: 'me@gmail.com' } as any;

        it('should mark the cleanup and store the flow result on success', async () => {
            mockConnectBYOEAddress.mockResolvedValue({
                status: 'success',
                address: buildAddress({ Email: 'me@gmail.com' }),
                importEmails: true,
            });
            await openSyncModal();

            await act(() => syncModalProps.onBYOECallback({ hasError: false, importEmails: true, token }));

            expect(mockConnectBYOEAddress).toHaveBeenCalledWith(
                expect.objectContaining({ token, importEmails: true, isUpsellShown: true })
            );
            expect(mockMarkInboxCleanupDue).toHaveBeenCalledWith({ importEmails: true });
            expect(mockEasySwitchDispatch).toHaveBeenCalledWith(
                expect.objectContaining({
                    payload: { connectedAddress: 'me@gmail.com', isPaid: false, skipImport: false },
                })
            );
        });

        it('should not wait for the cleanup to be marked before showing the success modal', async () => {
            mockConnectBYOEAddress.mockResolvedValue({
                status: 'success',
                address: buildAddress({ Email: 'me@gmail.com' }),
                importEmails: true,
            });
            mockMarkInboxCleanupDue.mockReturnValue(new Promise(() => {}));
            await openSyncModal();

            await act(() => syncModalProps.onBYOECallback({ hasError: false, importEmails: true, token }));

            expect(mockEasySwitchDispatch).toHaveBeenCalledWith(
                expect.objectContaining({ payload: expect.objectContaining({ connectedAddress: 'me@gmail.com' }) })
            );
        });

        it('should not connect when the token failed', async () => {
            await openSyncModal();

            await act(() => syncModalProps.onBYOECallback({ hasError: true, importEmails: true }));

            expect(mockConnectBYOEAddress).not.toHaveBeenCalled();
        });

        it('should notify when the address is already added', async () => {
            mockConnectBYOEAddress.mockResolvedValue({
                status: 'failure',
                reason: { type: 'already-added', addressID: 'existing-address' },
            });
            await openSyncModal();

            await act(() => syncModalProps.onBYOECallback({ hasError: false, importEmails: true, token }));

            expect(mockCreateNotification).toHaveBeenCalledWith({
                type: 'error',
                text: 'Address is already added to your account',
            });
            expect(mockMarkInboxCleanupDue).not.toHaveBeenCalled();
        });

        it('should open the claim modal for a claimable address', async () => {
            mockConnectBYOEAddress.mockResolvedValue({
                status: 'failure',
                reason: { type: 'claimable-address', email: 'me@gmail.com', importEmails: true },
            });
            await openSyncModal();

            await act(() => syncModalProps.onBYOECallback({ hasError: false, importEmails: true, token }));

            expect(await screen.findByText('Good to know before you connect')).toBeInTheDocument();
            expect(mockCreateNotification).not.toHaveBeenCalled();
        });

        it('should keep the claim modal open when the claim fails and close it once it goes through', async () => {
            mockConnectBYOEAddress.mockResolvedValue({
                status: 'failure',
                reason: { type: 'claimable-address', email: 'me@gmail.com', importEmails: true },
            });
            mockClaimBYOEAddress
                .mockResolvedValueOnce({ status: 'failure', stage: 'claim', reason: { type: 'unknown' } })
                .mockResolvedValueOnce({
                    status: 'success',
                    address: { Email: 'me@gmail.com' },
                    importEmails: true,
                });
            await openSyncModal();
            await act(() => syncModalProps.onBYOECallback({ hasError: false, importEmails: true, token }));
            await screen.findByText('Good to know before you connect');
            // The sync modal went away without taking the claim modal with it
            expect(screen.queryByTestId('GmailSyncModal')).not.toBeInTheDocument();

            const claimButton = screen.getByTestId('ClaimableAddressModal:connectButton');
            fireEvent.click(claimButton);
            await waitFor(() => expect(mockClaimBYOEAddress).toHaveBeenCalledTimes(1));
            expect(document.querySelector('.modal-two--out')).not.toBeInTheDocument();

            fireEvent.click(claimButton);
            // The modal is closing: jsdom does not run the exit animation that would remove it
            await waitFor(() => expect(document.querySelector('.modal-two--out')).toBeInTheDocument());
        });
    });
});
