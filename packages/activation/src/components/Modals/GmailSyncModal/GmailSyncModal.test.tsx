import { fireEvent, screen, waitFor } from '@testing-library/react';
import { vi } from 'vitest';

import { MAIL_APP_NAME } from '@proton/shared/lib/constants';

import { EASY_SWITCH_SOURCES, TIME_PERIOD } from '../../../interface';
import { mockAccountImportFlowTracker } from '../../../telemetry/mockTrackerOfGroup';
import { easySwitchRender } from '../../../tests/render';
import GmailSyncModal from './GmailSyncModal';

vi.mock('@proton/unleash/useFlag', () => ({
    __esModule: true,
    useFlag: vi.fn(() => true),
}));

vi.mock('@proton/unleash/useVariant', () => ({
    __esModule: true,
    useVariant: vi.fn(() => ({ name: 'Treatment', enabled: true })),
}));

vi.mock('../../../logic/StoreProvider', () => ({
    __esModule: true,
    default: ({ children }: any) => children,
}));

const mockDispatch = vi.fn();

vi.mock('../../../logic/store', () => ({
    useEasySwitchDispatch: () => mockDispatch,
    useEasySwitchSelector: vi.fn(() => undefined),
}));

vi.mock('../../../hooks/useOAuthPopup', () => ({
    __esModule: true,
    default: () => ({
        triggerOAuthPopup: vi.fn().mockImplementation(async ({ callback }: { callback: Function }) => {
            await callback({
                Code: 'auth-code',
                Provider: 'google',
                RedirectUri: 'http://redirect',
            });
        }),
        loadingConfig: false,
    }),
}));

vi.mock('../../../logic/sync/sync.actions', async () => ({
    ...(await vi.importActual('../../../logic/sync/sync.actions')),
    changeCreateLoadingState: vi.fn(),
    createSyncItem: vi.fn(() => ({ type: 'sync/create/fulfilled' })),
    createTokenItem: vi.fn(() => ({ type: 'token/create/fulfilled' })),
}));

describe('GmailSyncModal', () => {
    beforeEach(() => {
        mockDispatch.mockImplementation((action: any) => action);
    });

    it('should show the add byoe modal', () => {
        easySwitchRender(
            <GmailSyncModal
                open
                source={EASY_SWITCH_SOURCES.ACCOUNT_WEB_SETTINGS}
                onBYOECallback={() => {}}
                hasAccessToBYOE
            />
        );

        screen.getByText(`Bring your Gmail into ${MAIL_APP_NAME}`);
    });

    it('should send step_load when the BYOE modal is shown, with the source and whether it converts a forwarding', () => {
        const { reports } = mockAccountImportFlowTracker();

        easySwitchRender(
            <GmailSyncModal
                open
                source={EASY_SWITCH_SOURCES.ACCOUNT_WEB_SETTINGS}
                onBYOECallback={() => {}}
                hasAccessToBYOE
                expectedEmailAddress="me@gmail.com"
            />
        );

        expect(reports).toHaveLength(1);
        expect(reports[0]).toMatchObject({
            measurementGroup: 'any.web.account_import_flow',
            event: 'step_load',
            dimensions: {
                source: 'account-web-settings',
                provider: 'google',
                isConversion: 'true',
            },
        });
    });

    it('should not send step_load for the forwarding modal', () => {
        const { reports } = mockAccountImportFlowTracker();

        easySwitchRender(
            <GmailSyncModal
                open
                source={EASY_SWITCH_SOURCES.ACCOUNT_WEB_SETTINGS}
                onBYOECallback={() => {}}
                hasAccessToBYOE={false}
            />
        );

        expect(reports).toHaveLength(0);
    });

    it('should send step_interacted with the import choices when pressing connect', async () => {
        const { reports } = mockAccountImportFlowTracker();

        easySwitchRender(
            <GmailSyncModal
                open
                source={EASY_SWITCH_SOURCES.ACCOUNT_WEB_SETTINGS}
                onBYOECallback={() => {}}
                hasAccessToBYOE
            />
        );
        fireEvent.click(screen.getByText('Connect your email'));

        await waitFor(() => expect(reports.map((report) => report.event)).toContain('step_interacted'));
        const click = reports.find((report) => report.event === 'step_interacted');
        expect(click?.dimensions).toEqual({
            flow: 'byoe',
            step: 'connect_modal',
            action: 'sign_in',
            provider: 'google',
            hasImportEmails: 'true',
            importPeriodSelected: 'big_bang',
            variant: 'treatment',
        });
        expect(click?.values).toHaveProperty('activeMs');
    });

    it('should show the forwarding modal', () => {
        easySwitchRender(
            <GmailSyncModal
                open
                source={EASY_SWITCH_SOURCES.ACCOUNT_WEB_SETTINGS}
                onBYOECallback={() => {}}
                hasAccessToBYOE={false}
            />
        );

        screen.getByText('Automatically forward');
    });

    it('should show the free trial modal instead of the add byoe modal when it is a free trial', () => {
        easySwitchRender(
            <GmailSyncModal
                open
                source={EASY_SWITCH_SOURCES.ACCOUNT_WEB_SETTINGS}
                onBYOECallback={() => {}}
                hasAccessToBYOE
                isFreeTrial
            />
        );

        screen.getByTestId('EasySwitch:FreeTrialBYOEModal');
        expect(screen.queryByTestId('EasySwitch:AddBYOEModal')).toBeNull();
    });

    it('should not show the free trial modal without access to BYOE', () => {
        easySwitchRender(
            <GmailSyncModal
                open
                source={EASY_SWITCH_SOURCES.ACCOUNT_WEB_SETTINGS}
                onBYOECallback={() => {}}
                hasAccessToBYOE={false}
                isFreeTrial
            />
        );

        expect(screen.queryByTestId('EasySwitch:FreeTrialBYOEModal')).toBeNull();
        screen.getByText('Automatically forward');
    });

    it('should call onBYOECallback without import period from the free trial modal', async () => {
        const mockBYOECallback = vi.fn();

        easySwitchRender(
            <GmailSyncModal
                open
                source={EASY_SWITCH_SOURCES.ACCOUNT_WEB_SETTINGS}
                hasAccessToBYOE
                isFreeTrial
                onBYOECallback={mockBYOECallback}
            />
        );

        fireEvent.click(screen.getByLabelText(/Connect only/));
        fireEvent.click(screen.getByText('Continue with Google'));

        await waitFor(() => {
            expect(mockBYOECallback).toHaveBeenCalledWith({
                hasError: false,
                importEmails: false,
                importPeriod: undefined,
                token: undefined,
            });
        });
    });

    it('should call onBYOECallback with importEmails true when the checkbox is ticked', async () => {
        const mockSyncCallback = vi.fn();
        const mockBYOEWithImportCallback = vi.fn();

        easySwitchRender(
            <GmailSyncModal
                open
                source={EASY_SWITCH_SOURCES.ACCOUNT_WEB_SETTINGS}
                hasAccessToBYOE
                onSyncCallback={mockSyncCallback}
                onBYOECallback={mockBYOEWithImportCallback}
            />
        );

        fireEvent.click(screen.getByText('Connect your email'));

        await waitFor(() => {
            expect(mockSyncCallback).not.toHaveBeenCalled();
            expect(mockBYOEWithImportCallback).toHaveBeenCalledWith({
                hasError: false,
                importEmails: true,
                importPeriod: TIME_PERIOD.BIG_BANG,
                token: undefined,
            });
        });
    });

    it('should call onBYOECallback with importEmails false when the checkbox is unticked', async () => {
        const mockSyncCallback = vi.fn();
        const mockBYOEWithImportCallback = vi.fn();

        easySwitchRender(
            <GmailSyncModal
                open
                source={EASY_SWITCH_SOURCES.ACCOUNT_WEB_SETTINGS}
                hasAccessToBYOE
                onSyncCallback={mockSyncCallback}
                onBYOECallback={mockBYOEWithImportCallback}
            />
        );

        // Untick the import checkbox to connect without importing recent emails
        fireEvent.click(screen.getByTestId('AddBYOEModal:importCheckbox'));
        fireEvent.click(screen.getByText('Connect your email'));

        await waitFor(() => {
            expect(mockSyncCallback).not.toHaveBeenCalled();
            expect(mockBYOEWithImportCallback).toHaveBeenCalledWith({
                hasError: false,
                importEmails: false,
                importPeriod: undefined,
                token: undefined,
            });
        });
    });
    it('should call onBYOECallback with the selected import period', async () => {
        const mockBYOEWithImportCallback = vi.fn();

        easySwitchRender(
            <GmailSyncModal
                open
                source={EASY_SWITCH_SOURCES.ACCOUNT_WEB_SETTINGS}
                hasAccessToBYOE
                onBYOECallback={mockBYOEWithImportCallback}
            />
        );

        fireEvent.click(screen.getByText('Import all messages'));
        fireEvent.click(screen.getByText('Last 3 months only'));
        fireEvent.click(screen.getByText('Connect your email'));

        await waitFor(() => {
            expect(mockBYOEWithImportCallback).toHaveBeenCalledWith({
                hasError: false,
                importEmails: true,
                importPeriod: TIME_PERIOD.LAST_3_MONTHS,
                token: undefined,
            });
        });
    });
});
