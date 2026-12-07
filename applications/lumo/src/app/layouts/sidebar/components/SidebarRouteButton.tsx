import { useCallback } from 'react';
import { useHistory, useRouteMatch } from 'react-router-dom';

import type { IconName } from '../../../components/LumoIcon/LumoIcon';
import { SidebarItem } from './SidebarItem';

interface SidebarRouteButtonProps {
    icon: IconName;
    label: string;
    onItemClick: () => void;
    pathname: string;
    exact?: boolean;
    getDestination?: () => string;
}

export const SidebarRouteButton = ({
    icon,
    label,
    onItemClick,
    pathname,
    exact = false,
    getDestination,
}: SidebarRouteButtonProps) => {
    const history = useHistory();
    const match = useRouteMatch({ path: pathname, exact });
    const isExactMatch = match?.isExact ?? false;

    const handleClick = useCallback(() => {
        if (getDestination || !isExactMatch) {
            history.push(getDestination?.() ?? pathname);
        }
        onItemClick();
    }, [getDestination, history, isExactMatch, onItemClick, pathname]);

    return (
        <SidebarItem
            icon={icon}
            label={label}
            onClick={handleClick}
            className={match ? 'sidebar-item--active' : undefined}
        />
    );
};
