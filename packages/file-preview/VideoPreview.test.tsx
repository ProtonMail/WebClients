import { render } from '@testing-library/react';
import type { Mock } from 'vitest';

import VideoPreview from './VideoPreview';

describe('VideoPreview', () => {
    let createObjectURLSpy: Mock;

    beforeEach(() => {
        createObjectURLSpy = vi.fn().mockReturnValue('blob:mock-url');
        URL.createObjectURL = createObjectURLSpy;
        URL.revokeObjectURL = vi.fn();
    });

    it.each([
        ['video/mp4', 'video/mp4'],
        ['VIDEO/WEBM; codecs="vp8, vorbis"', 'video/webm'],
        ['video/mp4,text/html', 'application/octet-stream'],
        ['video/mp4/html', 'application/octet-stream'],
        ['video/x-unknown', 'video/x-unknown'],
    ])('gives the blob a sanitised type for mime type %j', (mimeType, expected) => {
        render(<VideoPreview mimeType={mimeType} contents={[new Uint8Array([1, 2, 3])]} />);
        const blob = createObjectURLSpy.mock.calls[0][0] as Blob;

        expect(blob.type).toBe(expected);
    });
});
