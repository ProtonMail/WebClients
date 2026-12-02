import { SupportedProtonDocsMimeTypes } from '../../lib/drive/constants';
import {
    FALLBACK_MIME_TYPE,
    couldPotentiallyBeRenderedAsSVG,
    getDocsConversionType,
    isConvertibleToProtonDocsDocument,
    mimeTypeToOpenInDocsType,
    sanitizeMimeType,
} from '../../lib/helpers/mimetype';

describe('mimetype', () => {
    describe('OpenDocument Text', () => {
        it('can be converted to a Proton document', () => {
            expect(isConvertibleToProtonDocsDocument(SupportedProtonDocsMimeTypes.odt)).toBe(true);
            expect(getDocsConversionType(SupportedProtonDocsMimeTypes.odt)).toBe('odt');
            expect(mimeTypeToOpenInDocsType(SupportedProtonDocsMimeTypes.odt)).toBeUndefined();
            expect(mimeTypeToOpenInDocsType(SupportedProtonDocsMimeTypes.odt, false, true)).toEqual({
                type: 'document',
                isNative: false,
            });
        });
    });

    describe('couldPotentiallyBeRenderedAsSVG', () => {
        it('matches the standard SVG mime type', () => {
            expect(couldPotentiallyBeRenderedAsSVG('image/svg+xml')).toBe(true);
        });

        it('matches legacy / alternative SVG mime types', () => {
            ['image/svg', 'application/svg+xml'].forEach((mimeType) => {
                expect(couldPotentiallyBeRenderedAsSVG(mimeType)).toBe(true);
            });
        });

        it('matches regardless of case', () => {
            ['IMAGE/SVG+XML', 'Image/Svg+Xml', 'image/SVG', 'APPLICATION/SVG+XML'].forEach((mimeType) => {
                expect(couldPotentiallyBeRenderedAsSVG(mimeType)).toBe(true);
            });
        });

        it('matches when a charset (or other parameter) is appended', () => {
            [
                'image/svg+xml; charset=utf-8',
                'image/svg+xml;charset=utf-8',
                'image/svg+xml; charset="UTF-8"',
                'image/svg; charset=utf-8',
                'application/svg+xml;charset=utf-8',
                'IMAGE/SVG+XML; charset=utf-8',
            ].forEach((mimeType) => {
                expect(couldPotentiallyBeRenderedAsSVG(mimeType)).toBe(true);
            });
        });

        it('does not match other image or document types', () => {
            [
                'image/png',
                'image/jpeg',
                'image/jpg',
                'image/gif',
                'image/webp',
                'image/avif',
                'application/pdf',
                'application/octet-stream',
                'application/json',
                'text/plain',
                'text/xml',
            ].forEach((mimeType) => {
                expect(couldPotentiallyBeRenderedAsSVG(mimeType)).toBe(false);
            });
        });

        it('does not match an empty mime type', () => {
            expect(couldPotentiallyBeRenderedAsSVG('')).toBe(false);
        });
    });

    describe('sanitizeMimeType', () => {
        it.each(['audio/mpeg', 'image/svg+xml', 'application/vnd.proton.doc'])(
            'keeps the valid media type %j',
            (mimeType) => {
                expect(sanitizeMimeType(mimeType)).toBe(mimeType);
            }
        );

        it.each([
            ['AUDIO/MPEG', 'audio/mpeg'],
            [' audio/mpeg ', 'audio/mpeg'],
            ['\taudio/mpeg\n', 'audio/mpeg'],
            ['Video/MP1S', 'video/mp1s'],
        ])('normalises case and surrounding whitespace of %j', (mimeType, expected) => {
            expect(sanitizeMimeType(mimeType)).toBe(expected);
        });

        it.each([
            ['audio/mpeg; codecs=mp3', 'audio/mpeg'],
            ['audio/mpeg;codecs=mp3', 'audio/mpeg'],
            ['text/plain; charset="UTF-8"', 'text/plain'],
            ['audio/mpeg; x=text/html', 'audio/mpeg'],
            ['video/webm; codecs="vp8, vorbis"', 'video/webm'],
        ])('drops the parameters of %j', (mimeType, expected) => {
            expect(sanitizeMimeType(mimeType)).toBe(expected);
        });

        it.each([
            'audio/mpeg,text/html',
            'audio/mpeg, text/html',
            'text/html,audio/mpeg',
            'audio/mpeg,text/html; charset=utf-8',
            'audio/mpeg/html',
            'audio//mpeg',
            'audio',
            '/mpeg',
            'audio/',
            '',
            '   ',
            '; audio/mpeg',
            'audio /mpeg',
            'audio/mp eg',
            'audio/mpeg\ntext/html',
            'audio/mpeg"',
            'audio/<script>',
            'audio/mpég',
            '.audio/mpeg',
            `audio/${'a'.repeat(128)}`,
        ])('falls back to application/octet-stream for the invalid %j', (mimeType) => {
            expect(sanitizeMimeType(mimeType)).toBe(FALLBACK_MIME_TYPE);
        });

        it.each([undefined, null])('falls back to application/octet-stream for %j', (mimeType) => {
            expect(sanitizeMimeType(mimeType)).toBe('application/octet-stream');
        });
    });
});
