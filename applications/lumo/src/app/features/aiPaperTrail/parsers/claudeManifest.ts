import type { ClaudeManifestDownload } from './types';

const CLAUDE_ORIGIN = 'https://claude.ai';
const DOWNLOAD_PATH = /^\/export\/[A-Za-z0-9_-]+\/download\/[A-Za-z0-9_-]+$/;
const CONVERSATIONS_FILENAME = /^conversations-\d+\.zip$/;

const parseDownloadUrl = (value: string): string | undefined => {
    try {
        const url = new URL(value);
        if (
            url.origin === CLAUDE_ORIGIN &&
            DOWNLOAD_PATH.test(url.pathname) &&
            url.href === `${CLAUDE_ORIGIN}${url.pathname}`
        ) {
            return url.href;
        }
    } catch {
        return undefined;
    }
};

export const parseClaudeManifest = (data: unknown): ClaudeManifestDownload[] | undefined => {
    if (
        !data ||
        typeof data !== 'object' ||
        !('version' in data && typeof data.version === 'string') ||
        !('total_files' in data && typeof data.total_files === 'number') ||
        !('data_files' in data && Array.isArray(data.data_files))
    ) {
        return undefined;
    }

    const files: unknown[] = data.data_files;
    const downloads: ClaudeManifestDownload[] = [];
    const seenUrls = new Set<string>();

    for (const file of files) {
        if (
            !file ||
            typeof file !== 'object' ||
            !('category' in file && file.category === 'conversations') ||
            !('filename' in file && typeof file.filename === 'string' && CONVERSATIONS_FILENAME.test(file.filename)) ||
            !('export_url' in file && typeof file.export_url === 'string')
        ) {
            continue;
        }

        const url = parseDownloadUrl(file.export_url);
        if (url && !seenUrls.has(url)) {
            downloads.push({ filename: file.filename, url });
            seenUrls.add(url);
        }
    }

    return downloads;
};
