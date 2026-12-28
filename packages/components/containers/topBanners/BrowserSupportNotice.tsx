import type { ReactNode } from 'react';

import { c } from 'ttag';

import { Href } from '@proton/atoms/Href/Href';
import { BRAND_NAME } from '@proton/shared/lib/constants';
import { getBrowser, getOS, isIos, isSafari, isWebKit } from '@proton/shared/lib/helpers/browser';
import { getKnowledgeBaseUrl } from '@proton/shared/lib/helpers/url';
import { Version } from '@proton/shared/lib/helpers/version';
import { CommonFeatureFlag } from '@proton/unleash/Flags';
import { useFlag } from '@proton/unleash/useFlag';

import TopBanner from './TopBanner';

interface SupportNotice {
    matches: () => boolean;
    /** Override the browser version for platform-based rollouts. */
    getVersion?: () => string | undefined;
    currentMinimum: string;
    nextMinimum: string;
    renderMessage: (nextMinimum: string) => ReactNode;
}

// Rollouts are checked in order. Remove an entry when its new minimum ships.
const notices: SupportNotice[] = [
    {
        matches: () => (getOS().name === 'iOS' ? isWebKit() : isSafari()),
        currentMinimum: '14',
        nextMinimum: '15.4',
        getVersion: () => {
            const os = getOS();
            // Compare the system WebKit version on iOS. Use Safari's version on iPads requesting desktop sites.
            return os.name === 'iOS' ? os.version : getBrowser().version;
        },
        renderMessage: (nextMinimum) => {
            const learnMore = (
                <Href key="recommended-browsers" href={getKnowledgeBaseUrl('/recommended-browsers')}>
                    {c('Link').t`Learn more`}
                </Href>
            );

            if (getOS().name === 'iOS' || isIos()) {
                return c('Browser support notice')
                    .jt`Starting in January 2027, ${BRAND_NAME} will require iOS or iPadOS ${nextMinimum} or later. Update your device or use another device. ${learnMore}`;
            }

            return c('Browser support notice')
                .jt`Starting in January 2027, ${BRAND_NAME} will require Safari ${nextMinimum} or later. Update Safari or switch to a supported browser. ${learnMore}`;
        },
    },
];

export const BrowserSupportNotice = () => {
    const noticesEnabled = useFlag(CommonFeatureFlag.BrowserSupportNotices);
    if (!noticesEnabled) {
        return null;
    }

    const notice = notices.find(({ matches, getVersion, currentMinimum, nextMinimum }) => {
        if (!matches()) {
            return false;
        }

        const version = getVersion ? getVersion() : getBrowser().version;
        if (!version || !/^\d+(\.\d+)*$/.test(version)) {
            return false;
        }

        const browserVersion = new Version(version);
        return browserVersion.isGreaterThanOrEqual(currentMinimum) && browserVersion.isSmallerThan(nextMinimum);
    });

    return notice ? <TopBanner className="bg-warning">{notice.renderMessage(notice.nextMinimum)}</TopBanner> : null;
};
