import { useSelector } from 'react-redux';

import { selectOrganizationLogo } from '../store/selectors/organization';
import { PassFeature } from '../types/api/features';
import type { MaybeNull } from '../types/utils';
import { useFeatureFlag } from './useFeatureFlag';

/** Organization logo as a data URL, or `null` when the organization has none,
 * the admin opted out of showing the organization name, or the feature is off. */
export const useOrganizationLogo = (): MaybeNull<string> => {
    const enabled = useFeatureFlag(PassFeature.PassOrganizationLogo);
    const logo = useSelector(selectOrganizationLogo);

    return enabled ? logo : null;
};
