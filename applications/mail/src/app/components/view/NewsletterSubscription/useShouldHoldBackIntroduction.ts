import { useAddresses } from '@proton/account/addresses/hooks';
import {
    selectReportEntriesByDate,
    selectReportsLoading,
} from '@proton/activation/src/logic/reports/reports.selectors';
import { useEasySwitchSelector } from '@proton/activation/src/logic/store';
import { FeatureCode } from '@proton/features/interface';
import { selectFeatures, shouldFeatureRefetch } from '@proton/features/reducer';
import useFeature from '@proton/features/useFeature';
import { useFlag } from '@proton/unleash/useFlag';

import { getFinishedBYOEImport } from '../../../helpers/byoeInboxCleanup';
import { useMailSelector } from '../../../store/hooks';

// True while the BYOE inbox cleanup can still open in place of the Mailing lists introduction, or it isn't known yet
export const useShouldHoldBackIntroduction = () => {
    const isInboxCleanupEnabled = useFlag('InboxBringYourOwnEmailCleanup');
    const { feature: cleanupFeature } = useFeature<boolean>(FeatureCode.BYOEInboxCleanupModal, isInboxCleanupEnabled);
    // Mail keeps feature values between loads, so a value this load hasn't refetched yet is unknown
    const isCleanupValueUnconfirmed = useMailSelector((state) => {
        return shouldFeatureRefetch(selectFeatures(state)[FeatureCode.BYOEInboxCleanupModal]);
    });
    const reportsLoadingState = useEasySwitchSelector(selectReportsLoading);
    const reportEntries = useEasySwitchSelector(selectReportEntriesByDate);
    const [addresses = [], isLoadingAddresses] = useAddresses();

    if (!isInboxCleanupEnabled) {
        return false;
    }
    if (isCleanupValueUnconfirmed) {
        return true;
    }
    if (cleanupFeature?.Value !== true) {
        return false;
    }

    const isWaitingForReports = reportsLoadingState === 'idle' || reportsLoadingState === 'pending';
    if (isWaitingForReports || isLoadingAddresses) {
        return true;
    }

    // Only a finished import into a current BYOE address can still open the cleanup
    const finishedImport = getFinishedBYOEImport({ entries: reportEntries, addresses, feature: cleanupFeature });
    return finishedImport?.outcome === 'done';
};
