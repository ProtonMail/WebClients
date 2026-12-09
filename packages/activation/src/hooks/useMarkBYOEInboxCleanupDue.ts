import { FeatureCode } from '@proton/features/interface';
import useFeature from '@proton/features/useFeature';
import { useFlag } from '@proton/unleash/useFlag';
import { useVariant } from '@proton/unleash/useVariant';
import noop from '@proton/utils/noop';

/**
 * Remembers that a BYOE connection started an import, so Mail can offer the inbox cleanup and the
 * Mailing lists spotlight later. Only group B (`Treatment`) of the cleanup's A/B test is marked due:
 * nothing is ever due for the comparison group. Failing to save either must never affect the connection
 * or the other save, so each error is ignored on its own.
 */
const useMarkBYOEInboxCleanupDue = () => {
    const isInboxCleanupEnabled = useFlag('InboxBringYourOwnEmailCleanup');
    const inboxCleanupVariant = useVariant('InboxBringYourOwnEmailCleanupExperiment');
    const { update: updateCleanup } = useFeature<boolean>(FeatureCode.BYOEInboxCleanupModal, false);
    const { update: updateSpotlight } = useFeature<boolean>(FeatureCode.BYOEInboxCleanupSpotlight, false);

    const markInboxCleanupDue = async ({ importEmails }: { importEmails: boolean }) => {
        if (!isInboxCleanupEnabled || inboxCleanupVariant.name !== 'Treatment' || !importEmails) {
            return;
        }

        await Promise.all([updateCleanup(true).catch(noop), updateSpotlight(true).catch(noop)]);
    };

    return markInboxCleanupDue;
};

export default useMarkBYOEInboxCleanupDue;
