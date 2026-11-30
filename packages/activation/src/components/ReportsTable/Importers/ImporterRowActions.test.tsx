import { fireEvent, screen, waitFor } from '@testing-library/dom';
import { type Mock, vi } from 'vitest';

import useSettingsLink from '@proton/components/components/link/useSettingsLink';

import { ApiImportProvider, ApiImporterError, ApiImporterState } from '../../../api/api.interface';
import { ImportType } from '../../../interface';
import { cancelImporter } from '../../../logic/importers/importers.actions';
import type * as ImportersActions from '../../../logic/importers/importers.actions';
import type { ActiveImporter, Importer } from '../../../logic/importers/importers.interface';
import { easySwitchRender } from '../../../tests/render';
import ImporterRowActions from './ImporterRowActions';

// useSettingsLink pulls in navigation/authentication context this test doesn't set up - stub it.
vi.mock('@proton/components/components/link/useSettingsLink', () => ({
    __esModule: true,
    default: vi.fn(),
}));

const trackEvent = vi.fn();
vi.mock('../../../hooks/useTrackImportAction', () => ({
    useTrackImportAction: () => trackEvent,
}));

// The OAuth reconnect looks up tokens and may open the Google popup - stub it.
const reconnectOAuthImport = vi.fn();
vi.mock('../../../hooks/useReconnectOAuthImport', () => ({
    useReconnectOAuthImport: () => ({ reconnectOAuthImport, loadingConfig: false }),
}));

vi.mock('@proton/mail/store/importerConfig/hooks', () => ({
    useApiEnvironmentConfig: () => [{}, false],
}));

const api = vi.fn();
vi.mock('@proton/app-context/useApi', () => ({
    useApi: () => api,
}));

// Record cancel calls. The test store has no active importers for the real thunk to read, so it returns a no-op
// thunk; the slices register reducers by the thunk's action types, so keep them.
vi.mock('../../../logic/importers/importers.actions', async (importOriginal) => {
    const actual = await importOriginal<typeof ImportersActions>();
    return {
        ...actual,
        cancelImporter: Object.assign(
            vi.fn(() => async () => {}),
            {
                pending: actual.cancelImporter.pending,
                fulfilled: actual.cancelImporter.fulfilled,
                rejected: actual.cancelImporter.rejected,
                typePrefix: actual.cancelImporter.typePrefix,
            }
        ),
    };
});

const isResumeRequest = (request: { url: string }) => request.url === 'importer/v1/importers/resume';
const marginWarning = 'Your mailbox may stop receiving email';
// A closed ModalTwo stays mounted with modal-two--out until its exit animation ends, which happy-dom doesn't run
const isCancelModalClosing = () =>
    screen.getByTestId('DriveCancelImportModal').closest('.modal-two')?.classList.contains('modal-two--out');

beforeEach(() => {
    vi.mocked(cancelImporter).mockClear();
    api.mockReset();
    api.mockResolvedValue({ Code: 1000 });
    reconnectOAuthImport.mockResolvedValue(undefined);
});

const importer: Importer = {
    ID: 'importer-id',
    account: 'user@gmail.com',
    products: [ImportType.DRIVE],
    provider: ApiImportProvider.GOOGLE,
};

const getActiveImporter = (overrides: Partial<ActiveImporter> = {}): ActiveImporter => ({
    localID: 'importer-id-Drive',
    importerID: 'importer-id',
    product: ImportType.DRIVE,
    importState: ApiImporterState.PAUSED,
    startDate: 0,
    ...overrides,
});

describe('ImporterRowActions', () => {
    it('warns before resuming a Drive import paused to keep a storage margin, and resumes on "Resume anyway"', async () => {
        easySwitchRender(
            <ImporterRowActions
                importer={importer}
                activeImporter={getActiveImporter({
                    errorCode: ApiImporterError.ERROR_CODE_QUOTA_SAFETY_MARGIN,
                })}
            />
        );

        fireEvent.click(screen.getByText('Resume'));
        screen.getByText('Your mailbox may stop receiving email');
        expect(api).not.toHaveBeenCalled();

        fireEvent.click(screen.getByText('Resume anyway'));
        expect(screen.queryByText(marginWarning)).toBeNull();
        await waitFor(() =>
            expect(api).toHaveBeenCalledWith(
                expect.objectContaining({
                    url: 'importer/v1/importers/resume',
                    data: expect.objectContaining({ ImporterID: 'importer-id' }),
                })
            )
        );
        expect(api.mock.calls.filter(([request]) => isResumeRequest(request))).toHaveLength(1);
    });

    it('closes the margin warning with the close button, without resuming', () => {
        easySwitchRender(
            <ImporterRowActions
                importer={importer}
                activeImporter={getActiveImporter({
                    errorCode: ApiImporterError.ERROR_CODE_QUOTA_SAFETY_MARGIN,
                })}
            />
        );

        fireEvent.click(screen.getByText('Resume'));
        fireEvent.click(screen.getByTestId('modal:close'));

        expect(screen.queryByText(marginWarning)).toBeNull();
        expect(api).not.toHaveBeenCalled();
    });

    it('lets the user upgrade instead of resuming past the storage margin', () => {
        const goToSettings = vi.fn();
        (useSettingsLink as Mock).mockReturnValue(goToSettings);

        easySwitchRender(
            <ImporterRowActions
                importer={importer}
                activeImporter={getActiveImporter({
                    errorCode: ApiImporterError.ERROR_CODE_QUOTA_SAFETY_MARGIN,
                })}
            />
        );

        fireEvent.click(screen.getByText('Resume'));
        fireEvent.click(screen.getByText('Upgrade'));

        expect(screen.queryByText(marginWarning)).toBeNull();
        expect(goToSettings).toHaveBeenCalledWith('/upgrade');
        expect(api.mock.calls.some(([request]) => isResumeRequest(request))).toBe(false);
    });

    it('resumes a Drive import paused for another reason without the margin warning', async () => {
        easySwitchRender(
            <ImporterRowActions
                importer={importer}
                activeImporter={getActiveImporter({
                    errorCode: ApiImporterError.ERROR_CODE_QUOTA_LIMIT,
                })}
            />
        );

        fireEvent.click(screen.getByText('Resume'));

        expect(screen.queryByText(marginWarning)).toBeNull();
        await waitFor(() => expect(api.mock.calls.some(([request]) => isResumeRequest(request))).toBe(true));
    });

    it('reconnects a Drive import paused by a connection error and tracks the resume once', async () => {
        easySwitchRender(
            <ImporterRowActions
                importer={importer}
                activeImporter={getActiveImporter({ errorCode: ApiImporterError.ERROR_CODE_IMAP_CONNECTION })}
            />
        );

        fireEvent.click(screen.getByText('Reconnect'));

        await waitFor(() => expect(reconnectOAuthImport).toHaveBeenCalledWith(importer, ImportType.DRIVE));
        expect(trackEvent).toHaveBeenCalledTimes(1);
        expect(trackEvent).toHaveBeenCalledWith('resume_import');
    });

    it('tracks the resume of a paused Drive import once', async () => {
        easySwitchRender(<ImporterRowActions importer={importer} activeImporter={getActiveImporter()} />);

        fireEvent.click(screen.getByText('Resume'));

        await waitFor(() => expect(api.mock.calls.some(([request]) => isResumeRequest(request))).toBe(true));
        expect(trackEvent).toHaveBeenCalledTimes(1);
        expect(trackEvent).toHaveBeenCalledWith('resume_import');
    });

    it('asks to confirm before canceling a Drive import, and keeps it on "Keep importing"', () => {
        easySwitchRender(<ImporterRowActions importer={importer} activeImporter={getActiveImporter()} />);

        fireEvent.click(screen.getByText('Cancel'));
        screen.getByText('Cancel this import?');
        screen.getByText(/deletes everything imported so far/);

        fireEvent.click(screen.getByText('Keep importing'));

        expect(isCancelModalClosing()).toBe(true);
        expect(cancelImporter).not.toHaveBeenCalled();
    });

    it('names the Drive cancel dialog by its title and describes it by its content only', () => {
        easySwitchRender(<ImporterRowActions importer={importer} activeImporter={getActiveImporter()} />);

        fireEvent.click(screen.getByText('Cancel'));

        const dialog = screen.getByTestId('DriveCancelImportModal').closest('dialog');
        const titleId = screen.getByText('Cancel this import?').id;
        expect(titleId).not.toBe('');
        expect(dialog).toHaveAttribute('aria-labelledby', titleId);
        // The title is not in the description, so it is not announced twice
        const description = document.getElementById(dialog?.getAttribute('aria-describedby') ?? '');
        expect(description).toHaveTextContent('deletes everything imported so far');
        expect(description).not.toHaveTextContent('Cancel this import?');
    });

    it('cancels the Drive import on "Cancel import"', () => {
        easySwitchRender(<ImporterRowActions importer={importer} activeImporter={getActiveImporter()} />);

        fireEvent.click(screen.getByText('Cancel'));
        fireEvent.click(screen.getByText('Cancel import'));

        expect(cancelImporter).toHaveBeenCalledWith({ activeImporterID: 'importer-id-Drive' });
        expect(isCancelModalClosing()).toBe(true);
    });

    // The modal stays on screen during its exit animation, so a second click can land on the button
    it('cancels the Drive import once when "Cancel import" is clicked twice', () => {
        easySwitchRender(<ImporterRowActions importer={importer} activeImporter={getActiveImporter()} />);

        fireEvent.click(screen.getByText('Cancel'));
        const cancelImportButton = screen.getByText('Cancel import');
        fireEvent.click(cancelImportButton);
        fireEvent.click(cancelImportButton);

        expect(cancelImporter).toHaveBeenCalledTimes(1);
    });

    // A Prompt submits on Enter or Space pressed on its dialog element (not on its children), so press them there
    it.each(['Enter', ' '])("doesn't cancel the Drive import on the %j key", (key) => {
        easySwitchRender(<ImporterRowActions importer={importer} activeImporter={getActiveImporter()} />);

        fireEvent.click(screen.getByText('Cancel'));
        fireEvent.keyDown(screen.getByTestId('DriveCancelImportModal').closest('.modal-two-dialog')!, { key });

        expect(cancelImporter).not.toHaveBeenCalled();
    });

    it('keeps the existing confirmation for Mail imports', () => {
        easySwitchRender(
            <ImporterRowActions
                importer={{ ...importer, products: [ImportType.MAIL] }}
                activeImporter={getActiveImporter({ localID: 'importer-id-Mail', product: ImportType.MAIL })}
            />
        );

        fireEvent.click(screen.getByText('Cancel'));
        screen.getByText('Import is incomplete!');
        expect(screen.queryByText('Cancel this import?')).toBeNull();
    });
});
