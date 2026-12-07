import type { CSSProperties, ReactElement } from 'react';
import { cloneElement, useEffect } from 'react';

import { c } from 'ttag';

import { useTheme } from '@proton/theme/ThemeProvider';
import clsx from '@proton/utils/clsx';

import useDrawer from '../../hooks/drawer/useDrawer';
import { useIsNgc } from '../../hooks/useIsNgc';

import './DrawerSidebar.scss';

interface Props {
    buttons: ReactElement<{ style?: CSSProperties }>[];
}

const DrawerSidebar = ({ buttons }: Props) => {
    const { setDrawerSidebarMounted, showDrawerSidebar } = useDrawer();
    const hasSidebar = buttons.length > 0;
    const theme = useTheme();
    const isNgc = useIsNgc();
    // The uplift has no prominent header
    const isProminent = theme.information.prominentHeader && !isNgc;

    useEffect(() => {
        setDrawerSidebarMounted(true);
    }, []);

    if (!hasSidebar || !showDrawerSidebar) {
        return null;
    }

    // Adding keys to buttons
    const clonedButtons = buttons.map((button, index) =>
        cloneElement(button, { key: button.key || `sidebar-button-${index}`, style: { '--index': index } })
    );

    return (
        <nav
            aria-label={c('Landmarks').t`Side panel`}
            className={clsx('drawer-sidebar hidden md:inline no-print', isProminent && 'ui-prominent')}
        >
            <span className="flex flex-column items-center py-3 h-full">
                <div className="flex flex-column items-center gap-5">{clonedButtons}</div>
            </span>
        </nav>
    );
};

export default DrawerSidebar;
