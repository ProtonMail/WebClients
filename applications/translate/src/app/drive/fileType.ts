const TYPES_BY_EXTENSION: Record<string, string> = {
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.pdf': 'application/pdf',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

export const getDriveFileType = (name: string, mediaType?: string) => {
    // A file uploaded without a known type has the type of any bytes.
    if (mediaType && mediaType !== 'application/octet-stream') {
        return mediaType;
    }
    const lowerName = name.toLowerCase();
    const extension = Object.keys(TYPES_BY_EXTENSION).find((candidate) => lowerName.endsWith(candidate));
    return extension ? TYPES_BY_EXTENSION[extension] : '';
};
