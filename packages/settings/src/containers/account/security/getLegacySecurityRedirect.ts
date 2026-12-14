import { getIsSubrouteAvailable, getSectionPath, getSubroutePath } from '@proton/components/containers/layout/helper';
import type { SectionConfig } from '@proton/components/containers/layout/interface';

import type { SecuritySettings } from '../routes';

// Query parameters toggles act on when they mount, from links outside the app (e.g. the unsubscribe links in Sentinel
// summary emails and Dark Web Monitoring alerts), and the id of the subpage that shows the toggle
const PARAM_SUBPAGES: Record<string, string> = {
    'enable-sentinel': 'sentinel',
    'sentinel-unsubscribe': 'sentinel',
    'dwm-enable': 'breaches',
    'dwm-unsubscribe': 'breaches',
};

// Anchors whose subpage has another id: `#sign-in-protection` opens Restrict sign-in (the Sign-in protection group's
// anchor is `#sign-in`)
const ANCHOR_SUBPAGES: Record<string, string> = {
    'sign-in-protection': 'sign-in-restriction',
};

// Anchors that open a section of Data and privacy. Both `#privacy` and `#data-collection` open Data collection
const DATA_PRIVACY_ANCHORS: Record<string, string> = {
    privacy: 'data-collection',
    'data-collection': 'data-collection',
    'third-party': 'third-party',
};

interface Params {
    /** `location.hash` of a URL on the Security overview, e.g. "#breaches" */
    hash: string;
    /** `location.search` of that URL, e.g. "?sentinel-unsubscribe=true" */
    search?: string;
    path: string;
    security: SecuritySettings;
    /** The Data and privacy page */
    dataPrivacy: SectionConfig;
}

/**
 * Links into Security can use an anchor (`/security#breaches`) or a toggle parameter
 * (`/security?sentinel-unsubscribe=true`), from emails, bookmarks and native apps. Returns where such a link should go:
 * the Security subpage whose id matches the anchor (Sentinel for its parameters), or a section of Data and privacy.
 * Returns undefined for links that still belong on the overview, such as a group (`#activity`), and for
 * unavailable subpages. The caller keeps the query string, so the subpage still acts on its parameters.
 */
export const getLegacySecurityRedirect = ({ hash, search = '', path, security, dataPrivacy }: Params) => {
    const anchor = hash.replace(/^#/, '');
    const param = [...new URLSearchParams(search).keys()].find((key) => PARAM_SUBPAGES[key]);

    if (!param && DATA_PRIVACY_ANCHORS[anchor]) {
        return { pathname: getSectionPath(path, dataPrivacy), hash: `#${DATA_PRIVACY_ANCHORS[anchor]}` };
    }

    // A toggle parameter wins over the anchor, as its subpage is the one that acts on it
    const subpageId = param ? PARAM_SUBPAGES[param] : ANCHOR_SUBPAGES[anchor] || anchor;
    if (!subpageId) {
        return undefined;
    }

    const subroute = Object.values(security.subrouteGroups)
        .flatMap((group) => Object.values(group.subroutes))
        .find(({ id }) => id === subpageId);

    if (!subroute || !getIsSubrouteAvailable(subroute)) {
        return undefined;
    }

    return { pathname: getSubroutePath(getSectionPath(path, security), subroute) };
};
