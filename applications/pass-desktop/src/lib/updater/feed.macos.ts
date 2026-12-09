import type { Session } from 'electron';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import type { Maybe } from '@proton/pass/types/utils';

import { userAgent } from '../user-agent';
import { getUpdateDownloadDir } from './download';

type MacUpdateEntry = { version: string; updateTo: { url: string; sha512?: string } };
export type MacReleasesJson = { currentRelease: string; releases: MacUpdateEntry[] };

export const fetchMacUpdateEntry = (
    session: Session,
    feedUrl: string,
    version: string
): Promise<Maybe<MacUpdateEntry>> =>
    session
        .fetch(feedUrl, { headers: { 'user-agent': userAgent() } })
        .then((r) => r.json() as Promise<MacReleasesJson>)
        .then((feed) => feed.releases?.find((release) => release.version === version));

// Squirrel.Mac only takes a feed URL: its only release points to the zip we already verified
export const writeLocalFeed = async (entry: MacUpdateEntry, zipPath: string): Promise<string> => {
    const feed: MacReleasesJson = {
        currentRelease: entry.version,
        releases: [{ ...entry, updateTo: { ...entry.updateTo, url: pathToFileURL(zipPath).href } }],
    };
    const feedPath = join(getUpdateDownloadDir(), 'RELEASES.json');
    await writeFile(feedPath, JSON.stringify(feed));
    return pathToFileURL(feedPath).href;
};
