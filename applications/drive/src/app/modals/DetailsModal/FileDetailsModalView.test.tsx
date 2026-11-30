import { screen } from '@testing-library/react';

import { renderWithProviders } from '@proton/components/testing/renderWithProviders';

import { FileDetailsModalView } from './FileDetailsModalView';
import type { FileDetails } from './useFileDetailsModalState';

const noop = () => {};

// Static props keep this a pure view test: how a photo node maps to these
// details is covered in useFileDetailsModalState.test.tsx.
const photoDetails: FileDetails = {
    uid: 'node-uid',
    hasDecryptionError: false,
    authorshipStatus: null,
    name: 'photo.jpg',
    location: 'Photos',
    createdBy: 'key-author',
    uploadedTime: new Date('2024-01-01T00:00:00Z'),
    isImported: false,
    file: {
        descriptiveMediaType: 'JPEG image',
        mediaType: 'image/jpeg',
        storageSize: 2048,
        claimedSize: 1900,
        claimedSha1: 'sha1-digest',
    },
    safeEntityInJson: '{}',
    fullEntityInJson: '{}',
};

describe('FileDetailsModalView', () => {
    it('shows type, media type, size and original size when file details are set', () => {
        renderWithProviders(
            <FileDetailsModalView
                open
                onClose={noop}
                onExit={noop}
                isLoading={false}
                hasError={false}
                title="Item details"
                details={photoDetails}
            />
        );

        expect(screen.getByText('Type')).toBeInTheDocument();
        expect(screen.getByText('JPEG image')).toBeInTheDocument();
        expect(screen.getByText('Media type')).toBeInTheDocument();
        expect(screen.getByText('image/jpeg')).toBeInTheDocument();
        expect(screen.getByTestId('file-size')).toBeInTheDocument();
        expect(screen.getByText('Original size')).toBeInTheDocument();
    });
});
