const MAX_FILE_NAME_LENGTH = 255;

const FORBIDDEN_CHARACTERS_REGEX =
    /[\u0000-\u001f\u007f-\u009f/\\\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069:*?"<>|]/g;

export const sanitizeFileName = (name: string, fallback = 'file'): string => {
    const sanitized = name
        .replace(FORBIDDEN_CHARACTERS_REGEX, '')
        .replace(/^[\s.]+/, '')
        .slice(0, MAX_FILE_NAME_LENGTH)
        .replace(/[\s.]+$/, '');

    return sanitized || fallback;
};
