import React from 'react';

import { render, screen } from '@testing-library/react';

import { renderWithProviders } from '@proton/components/testing/renderWithProviders';
import { NodeType } from '@proton/drive/sdk';
import { MimeAlbum } from '@proton/file-icons/icons/MimeAlbum';
import humanSize from '@proton/shared/lib/helpers/humanSize';

import { FileCard } from './FileCard';

describe('FileCard', () => {
    it('displays the file name', () => {
        renderWithProviders(
            <FileCard name="document.pdf" size={1024} mediaType="application/pdf" type={NodeType.File} />
        );
        expect(screen.getAllByText('document.pdf').length).toBeGreaterThan(0);
    });

    it('describes the file type in the icon, not the name again', () => {
        renderWithProviders(
            <FileCard name="document.pdf" size={1024} mediaType="application/pdf" type={NodeType.File} />
        );
        expect(screen.getByText('Adobe Portable Document Format (PDF)')).toHaveClass('sr-only');
    });

    it('displays a human-readable file size for files', () => {
        renderWithProviders(<FileCard name="photo.jpg" size={2048} mediaType="image/jpeg" type={NodeType.File} />);
        expect(screen.getByText(humanSize({ bytes: 2048 }))).toBeInTheDocument();
    });

    it('shows placeholder when size is undefined', () => {
        renderWithProviders(<FileCard name="file.txt" size={undefined} mediaType="text/plain" type={NodeType.File} />);
        expect(screen.getByText('--')).toBeInTheDocument();
    });

    it('does not show file size for folders', () => {
        renderWithProviders(<FileCard name="My Folder" size={999} mediaType={undefined} type={NodeType.Folder} />);
        expect(screen.queryByText(humanSize({ bytes: 999 }))).not.toBeInTheDocument();
    });

    it('shows the album icon and type for albums', () => {
        const { container } = renderWithProviders(
            <FileCard name="Holidays" size={undefined} mediaType={undefined} type={NodeType.Album} />
        );
        const albumIcon = render(<MimeAlbum size={7} />, { container: document.createElement('div') }).container;
        expect(container.querySelector('svg')?.innerHTML).toBe(albumIcon.querySelector('svg')?.innerHTML);
        expect(screen.getByText('Album')).toHaveClass('sr-only');
    });
});
