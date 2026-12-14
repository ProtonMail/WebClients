import { fireEvent, render, screen } from '@testing-library/react';

import SavedToDriveNotification from './SavedToDriveNotification';

const renderNotification = (fileName: string) => {
    const onOpenInDrive = vi.fn();
    const onClose = vi.fn();
    render(<SavedToDriveNotification fileName={fileName} onOpenInDrive={onOpenInDrive} onClose={onClose} />);
    return { onOpenInDrive, onClose };
};

describe('SavedToDriveNotification', () => {
    it('names the file as it was saved in Drive', () => {
        renderNotification('invoice (1).pdf');

        screen.getByText('“invoice (1).pdf” saved securely to Proton Drive');
    });

    it('shows a name of 26 characters in full', () => {
        renderNotification('board-minutes-26-12-08.pdf');

        screen.getByText('“board-minutes-26-12-08.pdf” saved securely to Proton Drive');
    });

    it('cuts a longer name in the middle, keeping its start and end, so the message stays within two lines', () => {
        renderNotification('quarterly-report-final-version-for-the-board.pdf');

        screen.getByText('“quarterly-rep…he-board.pdf” saved securely to Proton Drive');
    });

    it.each([
        ['empty', ''],
        ['only spaces', '   '],
    ])('says a file was saved without naming it when the name is %s', (_, fileName) => {
        renderNotification(fileName);

        screen.getByText('File saved securely to Proton Drive');
    });

    it('Open in Drive opens the file and closes the message', () => {
        const { onOpenInDrive, onClose } = renderNotification('invoice.pdf');

        fireEvent.click(screen.getByRole('button', { name: 'Open in Drive' }));

        expect(onOpenInDrive).toHaveBeenCalledTimes(1);
        expect(onClose).toHaveBeenCalledTimes(1);
    });
});
