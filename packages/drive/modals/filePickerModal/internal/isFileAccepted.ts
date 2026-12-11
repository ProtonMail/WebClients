import { isNativeProtonDocsAppFile } from '@proton/shared/lib/helpers/mimetype';

/**
 * Whether a file matches the accepted list, read like the `accept` attribute of a file input: extensions (`.pdf`),
 * exact mime types (`application/pdf`) or wildcards (`image/*`, `*\/*`). An empty or missing list accepts everything.
 *
 * Proton Docs and Sheets documents are never accepted, whatever the list says: they have no file content to read, and
 * Drive's download refuses them too.
 */
export const isFileAccepted = (file: { name: string; mediaType?: string }, accept: string[] | undefined) => {
    if (file.mediaType && isNativeProtonDocsAppFile(file.mediaType.toLowerCase())) {
        return false;
    }
    if (!accept?.length) {
        return true;
    }

    const name = file.name.toLowerCase();
    const type = file.mediaType?.toLowerCase();
    return accept.some((accepted) => {
        const pattern = accepted.trim().toLowerCase();
        if (pattern.startsWith('.')) {
            return name.endsWith(pattern);
        }
        if (!type) {
            return false;
        }
        if (pattern === '*/*') {
            return true;
        }
        if (pattern.endsWith('/*')) {
            return type.startsWith(pattern.slice(0, -1));
        }
        return type === pattern;
    });
};
