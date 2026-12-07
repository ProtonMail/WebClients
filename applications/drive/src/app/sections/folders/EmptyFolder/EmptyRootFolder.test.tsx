import { fireEvent, render, screen } from '@testing-library/react';

import type * as Telemetry from '../../../utils/telemetry';
import * as telemetry from '../../../utils/telemetry';
import { EmptyRootFolder } from './EmptyRootFolder';

vi.mock('../../../utils/telemetry', async (importOriginal) => {
    const actual = await importOriginal<typeof Telemetry>();
    return { ...actual, countActionWithTelemetry: vi.fn() };
});

let mockIsB2B = false;
let mockLoadingEntitlements = false;
vi.mock('@proton/activation/src/components/Modals/OAuth/Drive/useIsDriveImportRestricted', () => ({
    useIsDriveImportRestricted: () => mockIsB2B || mockLoadingEntitlements,
}));
vi.mock('@proton/activation/src/components/Modals/ProductSelectionModal/useProductSelectionSubmit', () => ({
    useProductSelectionSubmit: () => ({ handleSubmit: vi.fn() }),
}));
vi.mock('./EmptyFolderIllustration', () => ({ EmptyFolderIllustration: () => null }));

describe('EmptyRootFolder', () => {
    beforeEach(() => {
        vi.mocked(telemetry.countActionWithTelemetry).mockClear();
        mockIsB2B = false;
        mockLoadingEntitlements = false;
    });

    it('offers the Google Drive import for non B2B users', () => {
        render(<EmptyRootFolder />);

        expect(screen.getByText('Or import your files from')).toBeInTheDocument();
        expect(screen.getByText('Google Drive')).toBeInTheDocument();
    });

    it('links Dropbox and OneDrive to their knowledge base article for non B2B users', () => {
        render(<EmptyRootFolder />);

        expect(screen.getByRole('button', { name: 'Dropbox' })).toHaveAttribute(
            'href',
            expect.stringContaining('/import-files-dropbox')
        );
        expect(screen.getByRole('button', { name: 'OneDrive' })).toHaveAttribute(
            'href',
            expect.stringContaining('/import-files-one-drive')
        );
    });

    it.each([
        ['Dropbox', telemetry.Actions.EasySwitchDropboxEmptyViewClicked],
        ['OneDrive', telemetry.Actions.EasySwitchOneDriveEmptyViewClicked],
    ])('counts the %s click as %s', (name, action) => {
        render(<EmptyRootFolder />);

        fireEvent.click(screen.getByRole('button', { name }));

        expect(telemetry.countActionWithTelemetry).toHaveBeenCalledTimes(1);
        expect(telemetry.countActionWithTelemetry).toHaveBeenCalledWith(action);
    });

    it('hides the Google Drive import for B2B users', () => {
        mockIsB2B = true;
        render(<EmptyRootFolder />);

        expect(screen.queryByText('Or import your files from')).toBeNull();
        expect(screen.queryByText('Google Drive')).toBeNull();
        expect(screen.queryByText('Dropbox')).toBeNull();
        expect(screen.queryByText('OneDrive')).toBeNull();
    });

    it('hides the Google Drive, Dropbox and OneDrive imports while the B2B status is loading', () => {
        mockLoadingEntitlements = true;
        render(<EmptyRootFolder />);

        expect(screen.queryByText('Or import your files from')).toBeNull();
        expect(screen.queryByText('Google Drive')).toBeNull();
        expect(screen.queryByText('Dropbox')).toBeNull();
        expect(screen.queryByText('OneDrive')).toBeNull();
    });
});
