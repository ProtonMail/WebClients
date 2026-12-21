import { useRef } from 'react';

import { useEntitlementChecksForOrgAndUser } from '@proton/account/entitlementCatalog/hooks';
import { useUser } from '@proton/account/user/hooks';
import { useFlag } from '@proton/unleash/useFlag';

import { getCanSeeBYOE } from '../helpers/byoeAccess';

const useBYOEFeatureStatus = () => {
    const [user, loadingUser] = useUser();
    const [entitlements, loadingEntitlements] = useEntitlementChecksForOrgAndUser();
    const isBYOEFeatureEnabled = useFlag('InboxBringYourOwnEmail');

    const userCanSeeBYOE = !loadingEntitlements && getCanSeeBYOE({ user, entitlements });

    const isByoeEnabled = isBYOEFeatureEnabled && userCanSeeBYOE;
    const loading = loadingEntitlements || loadingUser;

    // The entitlements reload when the plan changes, for example once the free trial starts. The answer is only
    // known again afterwards: until then keep the last one, or every BYOE flow still open would be unmounted.
    const lastAnswer = useRef<boolean | undefined>(undefined);
    if (!loading) {
        lastAnswer.current = isByoeEnabled;
    }

    return [loading ? (lastAnswer.current ?? isByoeEnabled) : isByoeEnabled, loading] as const;
};

export default useBYOEFeatureStatus;
