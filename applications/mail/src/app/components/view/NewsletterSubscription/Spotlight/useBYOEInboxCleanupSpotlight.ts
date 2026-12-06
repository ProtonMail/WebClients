import { useRef } from 'react';

import useSpotlightShow from '@proton/components/components/spotlight/useSpotlightShow';
import useSpotlightOnFeature from '@proton/components/hooks/useSpotlightOnFeature';
import { FeatureCode } from '@proton/features/interface';
import useFeature from '@proton/features/useFeature';
import { useFlag } from '@proton/unleash/useFlag';
import noop from '@proton/utils/noop';

import useFinishedBYOEImportSenders from '../../../../hooks/useFinishedBYOEImportSenders';
import {
    trackMailingListsSpotlightClicked,
    trackMailingListsSpotlightShown,
} from '../../../../telemetry/byoeInboxCleanupEvents';

const SPOTLIGHT_FEATURE = FeatureCode.BYOEInboxCleanupSpotlight;

/**
 * Points to Mailing lists once the import into a newly connected BYOE address has finished and the inbox cleanup has
 * senders to offer, using `useFinishedBYOEImportSenders` with its own feature code. Mounted with the Mailing lists item,
 * so it only runs while the item is visible, and the spotlight stays due otherwise.
 *
 * `useSpotlightShow` skips it for this load when another spotlight, a modal or a dropdown is already showing, and it
 * stays due for the next load.
 */
export const useBYOEInboxCleanupSpotlight = () => {
    const isCleanupEnabled = useFlag('InboxBringYourOwnEmailCleanup');
    const senders = useFinishedBYOEImportSenders(SPOTLIGHT_FEATURE, true);
    // Set once someone has closed the Mailing lists welcome window, or the inbox cleanup has opened there instead
    const { feature: mailingListsOnboarding, loading: loadingMailingListsOnboarding } = useFeature<boolean>(
        FeatureCode.NewsletterSubscriptionViewOnboarding,
        isCleanupEnabled
    );
    const { update: updateNewsletterSpotlight } = useFeature<boolean>(
        FeatureCode.NewsletterSubscriptionSpotlight,
        false
    );

    // Waits for the Mailing lists welcome value, so the copy doesn't switch once the spotlight is on screen
    const { show, onDisplayed, onClose } = useSpotlightOnFeature(
        SPOTLIGHT_FEATURE,
        !!senders && !loadingMailingListsOnboarding
    );
    const shouldShowSpotlight = useSpotlightShow(show, 0);
    const isNewToMailingLists = mailingListsOnboarding?.Value !== true;
    const isDisplayedRef = useRef(false);

    // It doubles as the introduction to Mailing lists, so Mail's own Mailing lists spotlight never shows after it
    const handleDisplayed = () => {
        isDisplayedRef.current = true;
        onDisplayed();
        updateNewsletterSpotlight(false).catch(noop);
        trackMailingListsSpotlightShown();
    };

    // Opening Mailing lists closes it; it only counts as opened from the spotlight once the spotlight was on screen
    const handleOpenMailingLists = () => {
        if (isDisplayedRef.current) {
            isDisplayedRef.current = false;
            trackMailingListsSpotlightClicked();
        }
        onClose();
    };

    return {
        shouldShowSpotlight,
        isNewToMailingLists,
        onDisplayed: handleDisplayed,
        onClose,
        onOpenMailingLists: handleOpenMailingLists,
    };
};
