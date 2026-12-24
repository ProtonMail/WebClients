import { AbortError, getDrive } from '@proton/drive/sdk';

import { useDevicesStore } from '../useDevices.store';

// Returns the UIDs of the devices listed. Throws if the listing fails or is aborted.
export const loadDevices = async (abortSignal: AbortSignal): Promise<Set<string>> => {
    const { setItem: setDevice, startLoading, endLoading } = useDevicesStore.getState();
    startLoading();
    try {
        const listedUids = new Set<string>();
        for await (const device of getDrive().iterateDevices(abortSignal)) {
            // The SDK yields cached device roots without checking the signal.
            if (abortSignal.aborted) {
                throw new AbortError();
            }
            listedUids.add(device.uid);
            setDevice(device);
        }
        return listedUids;
    } finally {
        endLoading();
    }
};
