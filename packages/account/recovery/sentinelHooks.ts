import { useSelector } from '../store/hooks';
import { selectLegacySentinel } from './sentinelSelectors';

export const useHasSentinelRecoveryRules = () => {
    const { loading, ...value } = useSelector(selectLegacySentinel);
    return [value, loading] as const;
};
