import { c } from 'ttag';

import { isOwnAccessExpiring } from '../lib/shares/share.predicates';
import { PassFeature } from '../types/api/features';
import type { Share } from '../types/data/shares';
import type { Maybe } from '../types/utils';
import { epochToRemainingDuration } from '../utils/time/format';
import { useFeatureFlag } from './useFeatureFlag';

export const useAccessExpiryLabel = (share: Maybe<Share>): Maybe<string> => {
    const expirationEnabled = useFeatureFlag(PassFeature.Pass__V1_44__ShareWithExpiration);
    if (!expirationEnabled || !share || !isOwnAccessExpiring(share)) return undefined;

    return epochToRemainingDuration(share.expireTime!, {
        format: (remaining) => c('Info').t`Access expires in ${remaining}`,
    });
};
