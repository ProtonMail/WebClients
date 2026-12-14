import fs from 'node:fs/promises';
import path from 'node:path';

const removeGroupAndOtherWrite = async (target: string) => {
    const stats = await fs.lstat(target);
    if (!stats.isSymbolicLink() && stats.mode & 0o022) {
        await fs.chmod(target, stats.mode & ~0o022);
    }
};

/** Electron Forge `afterCopyExtraResources` hook. The Linux packages install the app as is under /usr/lib,
 * so a world-writable mode lets any local user replace its files. Sources: the CI checkout (umask 0000,
 * copied by `extraResource`) and some Electron Linux zips. Symlinks are skipped: chmod would follow them
 * out of the app. */
export const lockLinuxAppModes = async ({ buildPath, platform }: { buildPath: string; platform: string }) => {
    if (platform !== 'linux') {
        return;
    }
    const entries = await fs.readdir(buildPath, { recursive: true });
    // nosemgrep: path-join-resolve-traversal -- packager staging directory, not user input
    await Promise.all(
        [buildPath, ...entries.map((entry) => path.join(buildPath, entry))].map(removeGroupAndOtherWrite)
    );
};
