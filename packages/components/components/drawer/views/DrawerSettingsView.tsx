import type { ReactNode } from 'react';

import { c } from 'ttag';

import clsx from '@proton/utils/clsx';

import { useIsNgc } from '../../../hooks/useIsNgc';
import type { SelectedDrawerOption } from './DrawerView';
import DrawerView from './DrawerView';
import DefaultQuickSettings from './quickSettings/DefaultQuickSettings';

import './quickSettings/QuickSettings.scss';

interface Props {
    customAppSettings?: ReactNode;
}

const DrawerSettingsView = ({ customAppSettings }: Props) => {
    const isNgc = useIsNgc();
    const tab: SelectedDrawerOption = {
        text: c('Title').t`Settings`,
        value: 'settings',
    };

    const defaultSettings = (
        <div className="p-4 flex flex-column gap-2 overflow-auto">
            <DefaultQuickSettings />
        </div>
    );

    return (
        <DrawerView tab={tab} id="drawer-app-proton-settings" className={clsx('quickSettings', !isNgc && 'bg-lowered')}>
            {customAppSettings ? customAppSettings : defaultSettings}
        </DrawerView>
    );
};

export default DrawerSettingsView;
