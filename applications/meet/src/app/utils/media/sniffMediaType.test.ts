import { describe, expect, it } from 'vitest';

import { getInlineKind, sniffMediaType } from './sniffMediaType';

const bytesOf = (...parts: (number[] | string)[]) =>
    new Uint8Array(
        parts.flatMap((part) =>
            typeof part === 'string' ? [...part].map((character) => character.charCodeAt(0)) : part
        )
    );

describe('sniffMediaType', () => {
    it.each([
        ['image/png', bytesOf([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00])],
        ['image/jpeg', bytesOf([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10])],
        ['image/gif', bytesOf('GIF89a', [0x01, 0x00])],
        ['image/gif', bytesOf('GIF87a', [0x01, 0x00])],
        ['image/webp', bytesOf('RIFF', [0x24, 0x00, 0x00, 0x00], 'WEBPVP8 ')],
        ['video/mp4', bytesOf([0x00, 0x00, 0x00, 0x20], 'ftypisom', [0x00, 0x00, 0x02, 0x00])],
        ['video/mp4', bytesOf([0x00, 0x00, 0x00, 0x18], 'ftypmp42', [0x00, 0x00, 0x00, 0x00])],
        ['video/quicktime', bytesOf([0x00, 0x00, 0x00, 0x14], 'ftypqt  ', [0x00, 0x00, 0x02, 0x00])],
        ['video/webm', bytesOf([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0x01, 0x42, 0x82, 0x84], 'webm')],
    ])('recognises %s from its signature', (mediaType, bytes) => {
        expect(sniffMediaType(bytes)).toBe(mediaType);
    });

    it.each([
        ['an SVG image', bytesOf('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>')],
        ['an SVG image with an XML prolog', bytesOf('<?xml version="1.0"?><svg/>')],
        ['an HTML document', bytesOf('<!DOCTYPE html><html><body></body></html>')],
        ['plain text', bytesOf('just some notes')],
        ['a HEIF image in the MP4 container', bytesOf([0x00, 0x00, 0x00, 0x18], 'ftypheic', [0x00, 0x00, 0x00, 0x00])],
        ['a Matroska video that is not WebM', bytesOf([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x82, 0x88], 'matroska')],
        ['a truncated PNG signature', bytesOf([0x89, 0x50, 0x4e])],
        ['no bytes at all', new Uint8Array()],
    ])('has no inline type for %s', (_, bytes) => {
        expect(sniffMediaType(bytes)).toBeUndefined();
    });
});

describe('getInlineKind', () => {
    it('groups the inline media types into images and videos', () => {
        expect(getInlineKind('image/gif')).toBe('image');
        expect(getInlineKind('video/webm')).toBe('video');
    });

    it('has no inline kind for other media types', () => {
        expect(getInlineKind('image/svg+xml')).toBeUndefined();
        expect(getInlineKind('text/html')).toBeUndefined();
        expect(getInlineKind(undefined)).toBeUndefined();
    });
});
