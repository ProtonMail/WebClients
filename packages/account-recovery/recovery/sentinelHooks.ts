import { selectLegacySentinel } from '@proton/account/recovery/sentinelSelectors';
import { useSelector } from '@proton/account/store/hooks';

export const useHasSentinelRecoveryRules = () => {
    const { loading, ...value } = useSelector(selectLegacySentinel);
    return [value, loading] as const;
};
