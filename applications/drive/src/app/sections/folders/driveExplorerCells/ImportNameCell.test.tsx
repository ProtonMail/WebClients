import { act, fireEvent, screen } from '@testing-library/react';

import { ApiImportProvider, ApiImporterError } from '@proton/activation/src/api/api.interface';
import { ImportType } from '@proton/activation/src/interface';
import { renderWithProviders } from '@proton/components/testing/renderWithProviders';

import { ImportNameCell } from './ImportNameCell';

const importer = {
    ID: 'importer-id',
    account: 'user@example.com',
    products: [ImportType.DRIVE],
    provider: ApiImportProvider.GOOGLE,
};

// The tooltip opens after a delay: hover, then advance fake timers instead of waiting for it
const hoverToOpenTooltip = (element: HTMLElement) => {
    // React listens to mouseover for onMouseEnter
    fireEvent.mouseOver(element);
    act(() => {
        vi.advanceTimersByTime(1000);
    });
};

describe('ImportNameCell', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('shows a loader and the imported size while the import runs', () => {
        renderWithProviders(
            <ImportNameCell
                importingFolder={{
                    uid: 'uid',
                    name: 'google-drive-user',
                    startTime: new Date(2026, 0, 15),
                    importedBytes: 2048,
                }}
            />
        );

        expect(screen.getByText('google-drive-user')).toBeInTheDocument();
        hoverToOpenTooltip(screen.getByTestId('circle-loader'));

        expect(screen.getByText(/Importing from Google Drive…\s*2\.00 KB imported/)).toBeInTheDocument();
    });

    it('only says the import is running before anything is imported', () => {
        renderWithProviders(
            <ImportNameCell
                importingFolder={{
                    uid: 'uid',
                    name: 'google-drive-user',
                    startTime: new Date(2026, 0, 15),
                    importedBytes: 0,
                }}
            />
        );

        hoverToOpenTooltip(screen.getByTestId('circle-loader'));

        expect(screen.getByText('Importing from Google Drive…')).toBeInTheDocument();
        expect(screen.queryByText(/imported$/)).toBeNull();
    });

    it.each([
        { errorCode: ApiImporterError.ERROR_CODE_QUOTA_LIMIT, tooltip: /Import paused\s*More storage needed/ },
        { errorCode: ApiImporterError.ERROR_CODE_QUOTA_SAFETY_MARGIN, tooltip: /Import paused\s*Storage almost full/ },
        {
            errorCode: ApiImporterError.ERROR_CODE_IMAP_CONNECTION,
            tooltip: /Import interrupted\s*Reconnect Google Drive/,
        },
        { errorCode: undefined, tooltip: /Import paused\s*Resume or cancel your import/ },
        { errorCode: 99 as ApiImporterError, tooltip: /Import paused\s*Resume or cancel your import/ },
    ])('shows an error icon and why the import paused ($tooltip)', ({ errorCode, tooltip }) => {
        renderWithProviders(
            <ImportNameCell
                importingFolder={{
                    uid: 'uid',
                    name: 'google-drive-user',
                    startTime: new Date(2026, 0, 15),
                    importedBytes: 0,
                    pausedImport: { importer, errorCode },
                }}
            />
        );

        hoverToOpenTooltip(screen.getByTestId('import-error-icon'));

        expect(screen.getByText(tooltip)).toBeInTheDocument();
    });
});
