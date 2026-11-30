import { fireEvent, screen, waitFor } from '@testing-library/dom';
import { type Mock, vi } from 'vitest';

import useSettingsLink from '@proton/components/components/link/useSettingsLink';
import { SubscriptionModalContext } from '@proton/components/containers/payments/subscription/subscriptionModalContext';
import { SUBSCRIPTION_STEPS } from '@proton/payments/core/subscription/subscription-modal-constants';

import { ApiImportProvider, ApiImporterError } from '../../../../api/api.interface';
import { useReconnectOAuthImport } from '../../../../hooks/useReconnectOAuthImport';
import { ImportType } from '../../../../interface';
import type { Importer } from '../../../../logic/importers/importers.interface';
import { easySwitchRender } from '../../../../tests/render';
import { DriveImportPausedStep } from './DriveImportPausedStep';

// useSettingsLink pulls in navigation/authentication context this test doesn't set up - stub it.
vi.mock('@proton/components/components/link/useSettingsLink', () => ({
    __esModule: true,
    default: vi.fn(),
}));

// The reconnect flow calls the API and opens the Google OAuth popup - stub it.
vi.mock('../../../../hooks/useReconnectOAuthImport', () => ({
    useReconnectOAuthImport: vi.fn(),
}));

const api = vi.fn();
vi.mock('@proton/app-context/useApi', () => ({
    useApi: () => api,
}));

const mockUseSettingsLink = useSettingsLink as Mock;
const reconnectOAuthImport = vi.fn();
vi.mocked(useReconnectOAuthImport).mockReturnValue({ reconnectOAuthImport, loadingConfig: false });

const importer: Importer = {
    ID: 'importer-id',
    account: 'user@gmail.com',
    products: [ImportType.DRIVE],
    provider: ApiImportProvider.GOOGLE,
};

describe('DriveImportPausedStep', () => {
    it('lets the user dismiss the modal without navigating away', () => {
        const goToSettings = vi.fn();
        const onClose = vi.fn();
        mockUseSettingsLink.mockReturnValue(goToSettings);

        easySwitchRender(
            <DriveImportPausedStep
                importer={importer}
                errorCode={ApiImporterError.ERROR_CODE_QUOTA_LIMIT}
                onClose={onClose}
            />
        );
        screen.getByText('Resume or cancel your import in settings');
        fireEvent.click(screen.getByText('Maybe later'));

        expect(onClose).toHaveBeenCalled();
        expect(goToSettings).not.toHaveBeenCalled();
    });

    it('lets the user upgrade, closing the modal and navigating to the upgrade page', () => {
        const goToSettings = vi.fn();
        const onClose = vi.fn();
        mockUseSettingsLink.mockReturnValue(goToSettings);

        easySwitchRender(
            <DriveImportPausedStep
                importer={importer}
                errorCode={ApiImporterError.ERROR_CODE_QUOTA_LIMIT}
                onClose={onClose}
            />
        );
        fireEvent.click(screen.getByText('Upgrade'));

        expect(onClose).toHaveBeenCalled();
        expect(goToSettings).toHaveBeenCalledWith('/upgrade');
    });

    it('lets the user upgrade in the plan selection modal when the app provides it', () => {
        const goToSettings = vi.fn();
        const openSubscriptionModal = vi.fn();
        const onClose = vi.fn();
        mockUseSettingsLink.mockReturnValue(goToSettings);

        easySwitchRender(
            <SubscriptionModalContext.Provider value={[openSubscriptionModal, false, true]}>
                <DriveImportPausedStep
                    importer={importer}
                    errorCode={ApiImporterError.ERROR_CODE_QUOTA_LIMIT}
                    onClose={onClose}
                />
            </SubscriptionModalContext.Provider>
        );
        fireEvent.click(screen.getByText('Upgrade'));

        expect(onClose).toHaveBeenCalled();
        expect(openSubscriptionModal).toHaveBeenCalledWith({ step: SUBSCRIPTION_STEPS.PLAN_SELECTION });
        expect(goToSettings).not.toHaveBeenCalled();
    });

    it('lets the user resume in settings or upgrade when the import was paused to keep a storage margin', () => {
        const goToSettings = vi.fn();
        const onClose = vi.fn();
        mockUseSettingsLink.mockReturnValue(goToSettings);

        easySwitchRender(
            <DriveImportPausedStep
                importer={importer}
                errorCode={ApiImporterError.ERROR_CODE_QUOTA_SAFETY_MARGIN}
                onClose={onClose}
            />
        );
        screen.getByText('Your import is paused to save space');
        screen.getByText('Upgrade');
        fireEvent.click(screen.getByText('Resume in settings'));

        expect(onClose).toHaveBeenCalled();
        expect(goToSettings).toHaveBeenCalledWith('/easy-switch');
    });

    it('lets the user upgrade from an import paused to keep a storage margin', () => {
        const goToSettings = vi.fn();
        const onClose = vi.fn();
        mockUseSettingsLink.mockReturnValue(goToSettings);

        easySwitchRender(
            <DriveImportPausedStep
                importer={importer}
                errorCode={ApiImporterError.ERROR_CODE_QUOTA_SAFETY_MARGIN}
                onClose={onClose}
            />
        );
        fireEvent.click(screen.getByText('Upgrade'));

        expect(onClose).toHaveBeenCalled();
        expect(goToSettings).toHaveBeenCalledWith('/upgrade');
    });

    it('asks the user to reconnect when the import was paused by a connection error', async () => {
        const onClose = vi.fn();
        reconnectOAuthImport.mockResolvedValue(undefined);

        easySwitchRender(
            <DriveImportPausedStep
                importer={importer}
                errorCode={ApiImporterError.ERROR_CODE_IMAP_CONNECTION}
                onClose={onClose}
            />
        );
        screen.getByText('Your import was interrupted');
        screen.getByText('Cancel your import in settings');
        expect(screen.queryByText('Upgrade')).not.toBeInTheDocument();
        expect(screen.queryByText('Maybe later')).not.toBeInTheDocument();
        fireEvent.click(screen.getByText('Reconnect'));

        await waitFor(() => expect(onClose).toHaveBeenCalled());
        expect(reconnectOAuthImport).toHaveBeenCalledWith(importer, ImportType.DRIVE);
    });

    it('lets the user dismiss the connection error with the close button, its only way out', () => {
        const onClose = vi.fn();

        easySwitchRender(
            <DriveImportPausedStep
                importer={importer}
                errorCode={ApiImporterError.ERROR_CODE_IMAP_CONNECTION}
                onClose={onClose}
            />
        );
        fireEvent.click(screen.getByTestId('modal:close'));

        expect(onClose).toHaveBeenCalledTimes(1);
        expect(reconnectOAuthImport).not.toHaveBeenCalled();
    });

    it.each([
        ['without an error code', undefined],
        ['with an error code the app does not know', 99 as ApiImporterError],
    ])('says the import stopped and lets the user resume it when paused %s', async (_, errorCode) => {
        const onClose = vi.fn();
        api.mockReset();
        api.mockResolvedValue({ Code: 1000 });

        easySwitchRender(<DriveImportPausedStep importer={importer} errorCode={errorCode} onClose={onClose} />);
        screen.getByText('Your import is paused');
        expect(screen.queryByText('Upgrade')).not.toBeInTheDocument();
        fireEvent.click(screen.getByText('Resume import'));

        await waitFor(() => expect(onClose).toHaveBeenCalled());
        expect(api).toHaveBeenCalledWith(
            expect.objectContaining({
                url: 'importer/v1/importers/resume',
                data: expect.objectContaining({ ImporterID: 'importer-id' }),
            })
        );
    });

    it('closes the unknown-pause modal as soon as the import is resumed, without waiting for the events refresh', async () => {
        const onClose = vi.fn();
        api.mockReset();
        api.mockResolvedValue({ Code: 1000 });
        // The test render mocks useEventManager once this file's static imports ran, so import the mock here
        const { default: useEventManager } = await import('@proton/components/hooks/useEventManager');
        (useEventManager as unknown as { call: Mock }).call.mockReturnValueOnce(new Promise(() => {}));

        easySwitchRender(<DriveImportPausedStep importer={importer} onClose={onClose} />);
        fireEvent.click(screen.getByText('Resume import'));

        await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    });

    it("can't be closed while the import is resuming", async () => {
        const onClose = vi.fn();
        api.mockReset();
        api.mockReturnValue(new Promise(() => {}));

        easySwitchRender(<DriveImportPausedStep importer={importer} onClose={onClose} />);
        fireEvent.click(screen.getByText('Resume import'));

        await waitFor(() => expect(screen.getByTestId('modal:close')).toBeDisabled());
        const maybeLaterButton = screen.getByText('Maybe later').closest('button')!;
        expect(maybeLaterButton).toBeDisabled();
        fireEvent.keyDown(document.querySelector('dialog')!, { key: 'Escape' });
        fireEvent.click(maybeLaterButton);
        expect(onClose).not.toHaveBeenCalled();
    });

    it('disables "Resume import" while the import is resuming, so a second click sends no second request', async () => {
        api.mockReset();
        api.mockReturnValue(new Promise(() => {}));

        easySwitchRender(<DriveImportPausedStep importer={importer} onClose={vi.fn()} />);
        const resumeButton = screen.getByText('Resume import').closest('button')!;
        fireEvent.click(resumeButton);

        await waitFor(() => expect(resumeButton).toBeDisabled());
        fireEvent.click(resumeButton);
        expect(api.mock.calls.filter(([request]) => request.url === 'importer/v1/importers/resume')).toHaveLength(1);
    });

    it('keeps the unknown-pause modal open when resuming fails', async () => {
        const onClose = vi.fn();
        api.mockReset();
        api.mockRejectedValue(new Error('Import is not paused'));

        easySwitchRender(<DriveImportPausedStep importer={importer} onClose={onClose} />);
        fireEvent.click(screen.getByText('Resume import'));

        const resumeButton = screen.getByText('Resume import').closest('button');
        // The button is enabled again only once the failed request settled, so onClose had its chance to run
        await waitFor(() => expect(api).toHaveBeenCalled());
        await waitFor(() => expect(resumeButton).not.toBeDisabled());
        expect(onClose).not.toHaveBeenCalled();
    });
});
