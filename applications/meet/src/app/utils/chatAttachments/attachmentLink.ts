import { isProduction } from '@proton/shared/lib/helpers/sentry';

/** Drive's public link shape, https://<host>/urls/<token>#<password>, on whichever host the backend built it. */
export const isShareUrl = (url: string): boolean => {
    try {
        const { protocol, pathname, hash } = new URL(url);
        return protocol === 'https:' && /^\/urls\/[^/]+$/.test(pathname) && hash.length > 1;
    } catch {
        return false;
    }
};

/**
 * meet-core only accepts an attachment link on drive.proton.me, a host test environments don't build their links on.
 * Drive opens a share link from its token and password alone, so outside production the link moves to drive.proton.me.
 */
export const toSendableShareUrl = (url: string): string | undefined => {
    if (!isShareUrl(url)) {
        return undefined;
    }

    if (isProduction(window.location.host)) {
        return url;
    }

    const { pathname, hash } = new URL(url);
    return `https://drive.proton.me${pathname}${hash}`;
};
