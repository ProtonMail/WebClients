import { render, screen } from '@testing-library/react';

import AttachFromDriveFailedNotification from './AttachFromDriveFailedNotification';

const renderNotification = (fileNames: string[], driveMessage?: string) => {
    return render(<AttachFromDriveFailedNotification fileNames={fileNames} driveMessage={driveMessage} />);
};

describe('AttachFromDriveFailedNotification', () => {
    it("one file: 'Couldn't attach <name> from Proton Drive. Try again.' followed by Drive's reason when given", () => {
        const { container } = renderNotification(['invoice.pdf'], 'The file is no longer available.');

        expect(container).toHaveTextContent(
            "Couldn't attach invoice.pdf from Proton Drive. Try again. The file is no longer available."
        );
    });

    it("one file without a reason from Drive ends with 'Try again.'", () => {
        const { container } = renderNotification(['invoice.pdf']);

        expect(container.textContent?.trim()).toBe("Couldn't attach invoice.pdf from Proton Drive. Try again.");
    });

    it("one file too big to attach ends with the size limit, not 'Try again.'", () => {
        const { container } = render(<AttachFromDriveFailedNotification fileNames={['video.mp4']} tooBigToAttach />);

        expect(container.textContent?.trim()).toBe(
            "Couldn't attach video.mp4 from Proton Drive. Attachments are limited to 24 MB."
        );
    });

    it("several: 'Couldn't attach 2 files from Proton Drive: a, b'", () => {
        renderNotification(['a', 'b'], 'Ignored for several files');

        screen.getByText("Couldn't attach 2 files from Proton Drive: a, b");
    });

    it('long names are shortened', () => {
        renderNotification(['quarterly-report-final-version-for-the-board.pdf', 'b.pdf']);

        screen.getByText("Couldn't attach 2 files from Proton Drive: quarterly-rep…he-board.pdf, b.pdf");
    });
});
