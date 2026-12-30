import { useMeetEventSim } from '../dev/useMeetEventSim';
import { useBridges } from './bridges/useBridges';
import { useScreenShareUpdates } from './screenShare/useScreenShareUpdates';
import { useActiveSpeakerUpdates } from './useActiveSpeakerUpdates';
import { useAdaptiveJitterBuffer } from './useAdaptiveJitterBuffer';
import { useCpuLoadShedding } from './useCpuLoadShedding';
import { useMeetingTimeout } from './useMeetingTimeout';
import { useNetworkLoadShedding } from './useNetworkLoadShedding';
import { usePaginationSizeUpdates } from './usePaginationSizeUpdates';

export const useMeetingInitialisation = () => {
    useBridges();
    usePaginationSizeUpdates();
    useScreenShareUpdates();
    useActiveSpeakerUpdates();
    useMeetingTimeout();
    useCpuLoadShedding();
    useNetworkLoadShedding();
    useAdaptiveJitterBuffer();
    useMeetEventSim();
};
