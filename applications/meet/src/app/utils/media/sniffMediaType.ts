type InlineMediaType =
    | 'image/png'
    | 'image/jpeg'
    | 'image/gif'
    | 'image/webp'
    | 'video/mp4'
    | 'video/quicktime'
    | 'video/webm';

export type InlineKind = 'image' | 'video';

/** WebM declares its doctype inside the EBML header, which ends well before this. */
export const MEDIA_SIGNATURE_BYTES = 64;

const matchesAt = (bytes: Uint8Array<ArrayBuffer>, offset: number, signature: number[]): boolean =>
    bytes.length >= offset + signature.length && signature.every((byte, index) => bytes[offset + index] === byte);

const ascii = (text: string) => [...text].map((character) => character.charCodeAt(0));

const includesAscii = (bytes: Uint8Array<ArrayBuffer>, text: string): boolean => {
    const signature = ascii(text);

    for (let offset = 0; offset + signature.length <= bytes.length; offset++) {
        if (matchesAt(bytes, offset, signature)) {
            return true;
        }
    }

    return false;
};

/** HEIF and AVIF images share the ISO base media container, so only video brands count. */
const MP4_BRANDS = ['isom', 'iso2', 'iso4', 'iso5', 'iso6', 'mp41', 'mp42', 'avc1', 'dash', 'M4V '];

const SIGNATURES: {
    mediaType: InlineMediaType;
    kind: InlineKind;
    matches: (bytes: Uint8Array<ArrayBuffer>) => boolean;
}[] = [
    {
        mediaType: 'image/png',
        kind: 'image',
        matches: (bytes) => matchesAt(bytes, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    },
    { mediaType: 'image/jpeg', kind: 'image', matches: (bytes) => matchesAt(bytes, 0, [0xff, 0xd8, 0xff]) },
    {
        mediaType: 'image/gif',
        kind: 'image',
        matches: (bytes) => matchesAt(bytes, 0, ascii('GIF87a')) || matchesAt(bytes, 0, ascii('GIF89a')),
    },
    {
        mediaType: 'image/webp',
        kind: 'image',
        matches: (bytes) => matchesAt(bytes, 0, ascii('RIFF')) && matchesAt(bytes, 8, ascii('WEBP')),
    },
    {
        mediaType: 'video/mp4',
        kind: 'video',
        matches: (bytes) =>
            matchesAt(bytes, 4, ascii('ftyp')) && MP4_BRANDS.some((brand) => matchesAt(bytes, 8, ascii(brand))),
    },
    {
        mediaType: 'video/quicktime',
        kind: 'video',
        matches: (bytes) => matchesAt(bytes, 4, ascii('ftyp')) && matchesAt(bytes, 8, ascii('qt  ')),
    },
    {
        mediaType: 'video/webm',
        kind: 'video',
        matches: (bytes) =>
            matchesAt(bytes, 0, [0x1a, 0x45, 0xdf, 0xa3]) &&
            includesAscii(bytes.subarray(0, MEDIA_SIGNATURE_BYTES), 'webm'),
    },
];

export const sniffMediaType = (bytes: Uint8Array<ArrayBuffer>): InlineMediaType | undefined =>
    SIGNATURES.find(({ matches }) => matches(bytes))?.mediaType;

export const getInlineKind = (mediaType: string | undefined): InlineKind | undefined =>
    SIGNATURES.find((signature) => signature.mediaType === mediaType)?.kind;
