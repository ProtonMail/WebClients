import type { ReportMeetError } from '@proton/meet/hooks/useMeetErrorReporting';

import type { CreateProcessorOptions, NoiseCancellationModel } from '../../types';
import { DEEPFILTERNET_SAMPLE_RATE, DeepFilterNetFilter, isDeepFilterNetSupported } from './processor';

export const createDeepFilterNetModel = ({
    isMobileEnabled,
    reportError,
}: {
    isMobileEnabled: boolean;
    reportError: ReportMeetError;
}): NoiseCancellationModel => ({
    id: 'deepfilternet',
    audioContextSampleRate: DEEPFILTERNET_SAMPLE_RATE,
    isSupported: () => isDeepFilterNetSupported(isMobileEnabled),
    isNative: false,
    createProcessor: ({ onDisabledForPerformance, onFailed }: CreateProcessorOptions = {}) =>
        DeepFilterNetFilter({ reportError, onDisabledForPerformance, onFailed }),
});
