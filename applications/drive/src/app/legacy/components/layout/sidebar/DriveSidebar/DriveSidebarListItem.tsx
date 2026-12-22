import type { MouseEventHandler } from 'react';
import * as React from 'react';

import SidebarListItem from '@proton/components/components/sidebar/SidebarListItem';
import SidebarListItemContent from '@proton/components/components/sidebar/SidebarListItemContent';
import SidebarListItemContentIcon from '@proton/components/components/sidebar/SidebarListItemContentIcon';
import useEventManager from '@proton/components/hooks/useEventManager';
import { getBusDriver } from '@proton/drive/modules/busDriver';
import useLoading from '@proton/hooks/useLoading';
import type { IconComponent } from '@proton/icons/component';
import { wait } from '@proton/shared/lib/helpers/promise';
import clsx from '@proton/utils/clsx';

import { useVolumesState } from '../../../../../legacy/store/_volumes';
import SidebarListItemLink from '../SidebarListItemLink';

interface DriveSidebarListItemProps {
    children: React.ReactNode;
    icon: IconComponent;
    shareId?: string;
    to: string;
    rightIcon?: React.ReactNode;
    onDoubleClick?: () => void;
    style?: React.CSSProperties;
    onClick?: MouseEventHandler<HTMLLIElement>;
    className?: string;
    forceReload?: boolean;
    collapsed: boolean;
}

const DriveSidebarListItem = ({
    to,
    children,
    icon: Icon,
    shareId,
    rightIcon,
    onDoubleClick,
    style,
    onClick,
    className,
    forceReload,
    collapsed,
}: DriveSidebarListItemProps) => {
    const coreEventManager = useEventManager();
    const volumeState = useVolumesState();
    const [refreshing, withRefreshing] = useLoading(false);

    const left = Icon ? <SidebarListItemContentIcon icon={Icon} /> : null;

    const handleDoubleClick = () => {
        onDoubleClick?.();

        if (!refreshing && shareId) {
            const volumeId = volumeState.findVolumeId(shareId);

            if (volumeId) {
                withRefreshing(
                    Promise.all([coreEventManager.call(), getBusDriver().pollSdkEventsMyUpdatesNow(), wait(1000)])
                ).catch(console.warn);
            }
        }
    };

    return (
        <SidebarListItem onClick={onClick}>
            <SidebarListItemLink to={to} forceReload={forceReload || false}>
                <SidebarListItemContent
                    className={clsx(className, 'flex flex-nowrap', collapsed && 'justify-center')}
                    onDoubleClick={handleDoubleClick}
                    left={left}
                    right={rightIcon}
                    title={typeof children === 'string' ? children : undefined}
                    data-testid="sidebar-main-sections"
                    style={style}
                    collapsed={collapsed}
                >
                    {children}
                </SidebarListItemContent>
            </SidebarListItemLink>
        </SidebarListItem>
    );
};

export default DriveSidebarListItem;
