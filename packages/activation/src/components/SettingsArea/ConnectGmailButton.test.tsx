import { act, fireEvent, render, screen } from '@testing-library/react';
import { type MockedFunction, vi } from 'vitest';

import { useAddresses } from '@proton/account/addresses/hooks';
import { useUser } from '@proton/account/user/hooks';
import { MAX_SYNC_FREE_USER, MAX_SYNC_PAID_USER } from '@proton/byoe/src/constants';
import ModalsProvider from '@proton/components/containers/modals/Provider';
import { PRODUCT_BIT } from '@proton/shared/lib/constants';
import type { Address } from '@proton/shared/lib/interfaces/Address';
import { useFlag } from '@proton/unleash/useFlag';

import { useConnectBYOEAddress } from '../../byoe/useConnectBYOEAddress';
import useBYOEAddressesCounts from '../../hooks/useBYOEAddressesCounts';
import useMarkBYOEInboxCleanupDue from '../../hooks/useMarkBYOEInboxCleanupDue';
import { EASY_SWITCH_SOURCES } from '../../interface';
import type { Sync } from '../../logic/sync/sync.interface';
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

vi.mock('../../hooks/useMarkBYOEInboxCleanupDue');
const mockUseMarkBYOEInboxCleanupDue = useMarkBYOEInboxCleanupDue as MockedFunction<any>;

const mockConnectBYOEAddress = vi.fn();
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

vi.mock('@proton/app-context/useNotifications', () => ({
    useNotifications: () => ({
        createNotification: mockCreateNotification,
    }),
}));

const mockUseFlag = useFlag as MockedFunction<any>;

describe('ConnectGmailButton', () => {
    beforeEach(() => {
        mockUseFlag.mockReturnValue(false);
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

    it('should open sync modal when clicked and user has quota left', () => {
        mockUseUser.mockReturnValue([{}, false]);
        render(
            <ModalsProvider>
                <ConnectGmailButton showIcon source={EASY_SWITCH_SOURCES.ACCOUNT_WEB_SETTINGS} />
            </ModalsProvider>
        );
        fireEvent.click(screen.getByTestId('ProviderButton:googleCardForward'));
        expect(screen.getByTestId('GmailSyncModal')).toBeInTheDocument();
    });

    it('should open the sync modal as a free trial when the free trial flag is on', () => {
        mockUseFlag.mockImplementation((flag: string) => flag === 'BYOEFreeTrial');
        render(
            <ModalsProvider>
                <ConnectGmailButton showIcon source={EASY_SWITCH_SOURCES.ACCOUNT_WEB_SETTINGS} />
            </ModalsProvider>
        );
        fireEvent.click(screen.getByTestId('ProviderButton:googleCardForward'));
        expect(syncModalProps.isFreeTrial).toBe(true);
    });

    it('should open the sync modal without the free trial when the free trial flag is off', () => {
        render(
            <ModalsProvider>
                <ConnectGmailButton showIcon source={EASY_SWITCH_SOURCES.ACCOUNT_WEB_SETTINGS} />
            </ModalsProvider>
        );
        fireEvent.click(screen.getByTestId('ProviderButton:googleCardForward'));
        expect(syncModalProps.isFreeTrial).toBe(false);
    });

    it('should open upsell modal when user is free and has a byoe', () => {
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
        expect(screen.getByTestId('UpsellModal')).toBeInTheDocument();
    });

    it('should open conversion modal when user is free and has a sync', () => {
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
        expect(screen.getByTestId('converstionModal')).toBeInTheDocument();
    });

    it('should open limit modal when paid user has reached byoe limit', () => {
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
        screen.getByText('Limit reached');
    });

    it('should open conversion modal when paid user has reached sync limit', () => {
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
        expect(screen.getByTestId('converstionModal')).toBeInTheDocument();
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
                address: { Email: 'me@gmail.com' },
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
                address: { Email: 'me@gmail.com' },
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
            mockConnectBYOEAddress.mockResolvedValue({ status: 'failure', reason: { type: 'already-added' } });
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

            expect(mockCreateNotification).not.toHaveBeenCalled();
        });
    });
});
