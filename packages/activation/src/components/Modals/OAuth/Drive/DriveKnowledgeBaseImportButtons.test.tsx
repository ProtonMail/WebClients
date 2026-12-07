import { fireEvent, render, screen } from '@testing-library/react';

import { DriveKnowledgeBaseImportButtons } from './DriveKnowledgeBaseImportButtons';

describe('DriveKnowledgeBaseImportButtons', () => {
    it('links Dropbox and OneDrive to their knowledge base article in a new tab', () => {
        render(<DriveKnowledgeBaseImportButtons onClick={vi.fn()} />);

        const dropbox = screen.getByRole('button', { name: 'Dropbox' });
        const oneDrive = screen.getByRole('button', { name: 'OneDrive' });

        expect(dropbox).toHaveAttribute('href', expect.stringContaining('/import-files-dropbox'));
        expect(oneDrive).toHaveAttribute('href', expect.stringContaining('/import-files-one-drive'));
        [dropbox, oneDrive].forEach((link) => {
            expect(link).toHaveAttribute('target', '_blank');
            expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'));
        });
    });

    it('reports the clicked provider', () => {
        const onClick = vi.fn();
        render(<DriveKnowledgeBaseImportButtons onClick={onClick} />);

        fireEvent.click(screen.getByRole('button', { name: 'Dropbox' }));
        expect(onClick).toHaveBeenLastCalledWith('dropbox');

        fireEvent.click(screen.getByRole('button', { name: 'OneDrive' }));
        expect(onClick).toHaveBeenLastCalledWith('onedrive');
        expect(onClick).toHaveBeenCalledTimes(2);
    });

    it('passes className to both buttons', () => {
        render(<DriveKnowledgeBaseImportButtons onClick={vi.fn()} className="mb-2" />);

        expect(screen.getByRole('button', { name: 'Dropbox' })).toHaveClass('mb-2');
        expect(screen.getByRole('button', { name: 'OneDrive' })).toHaveClass('mb-2');
    });
});
