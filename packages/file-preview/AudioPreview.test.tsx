import { render } from '@testing-library/react';
import type { Mock } from 'vitest';

import AudioPreview from './AudioPreview';

describe('AudioPreview', () => {
    let createObjectURLSpy: Mock;

    beforeEach(() => {
        createObjectURLSpy = vi.fn().mockReturnValue('blob:mock-url');
        URL.createObjectURL = createObjectURLSpy;
        URL.revokeObjectURL = vi.fn();
    });

    it.each([
        ['audio/mpeg', 'audio/mpeg'],
        ['AUDIO/MPEG', 'audio/mpeg'],
        [' audio/mpeg ', 'audio/mpeg'],
        ['audio/mpeg; codecs=mp3', 'audio/mpeg'],
        ['audio/ogg', 'audio/ogg'],
        ['audio/mpeg,text/html', 'application/octet-stream'],
        ['audio/mpeg, text/html', 'application/octet-stream'],
        ['text/html,audio/mpeg', 'application/octet-stream'],
        ['audio/x-unknown', 'audio/x-unknown'],
    ])('gives the blob a sanitised type for mime type %j', (mimeType, expected) => {
        render(<AudioPreview mimeType={mimeType} contents={[new Uint8Array([1, 2, 3])]} />);
        const blob = createObjectURLSpy.mock.calls[0][0] as Blob;

        expect(blob.type).toBe(expected);
    });
});
