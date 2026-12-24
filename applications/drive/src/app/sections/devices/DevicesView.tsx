import { useEffect } from 'react';

import { c } from 'ttag';

import useAppTitle from '@proton/components/hooks/useAppTitle';
import { handleSdkError } from '@proton/drive/legacy/errorHandling';

import { getDevicesSectionName } from '../../legacy/components/sections/Devices/constants';
import { ToolbarRow } from '../../statelessComponents/ToolbarRow/ToolbarRow';
import { DevicesBrowser } from './DevicesBrowser';
import { useDevicesActions } from './actions/useDevicesActions';
import { DevicesToolbar } from './connectedComponents/DevicesToolbar';
import { loadDevices } from './loaders/loadDevices';
import { subscribeToDevicesEvents } from './subscribeToDevicesEvents';

export function DevicesView() {
    const sectionTitle = getDevicesSectionName();
    useAppTitle(sectionTitle);
    const { modals, handleRename, handleRemove } = useDevicesActions();

    useEffect(() => {
        const ac = new AbortController();
        void loadDevices(ac.signal).catch((error) =>
            handleSdkError(error, { fallbackMessage: c('Notification').t`Error while listing devices` })
        );
        return () => {
            ac.abort();
        };
    }, []);

    // Subscribe once: unsubscribing aborts a reload after REFRESH_TREE.
    useEffect(() => {
        const unsubscribe = subscribeToDevicesEvents();

        return () => {
            unsubscribe();
        };
    }, []);

    return (
        <>
            <ToolbarRow
                titleArea={<span className="text-strong pl-1">{sectionTitle}</span>}
                toolbar={<DevicesToolbar onRename={handleRename} onRemove={handleRemove} />}
            />
            <DevicesBrowser onRename={handleRename} onRemove={handleRemove} />
            {modals.renameDeviceModal}
            {modals.removeDeviceModal}
        </>
    );
}
