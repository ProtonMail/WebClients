import { fireEvent, render, screen } from '@testing-library/react';

import SavedFilesToDriveNotification from './SavedFilesToDriveNotification';

describe('SavedFilesToDriveNotification', () => {
    it('Open Drive calls the handler and closes the message', () => {
        const onOpenDrive = vi.fn();
        const onClose = vi.fn();
        render(<SavedFilesToDriveNotification savedFileCount={2} onOpenDrive={onOpenDrive} onClose={onClose} />);

        fireEvent.click(screen.getByRole('button', { name: 'Open Drive' }));

        expect(onOpenDrive).toHaveBeenCalledTimes(1);
        expect(onClose).toHaveBeenCalledTimes(1);
    });
});
