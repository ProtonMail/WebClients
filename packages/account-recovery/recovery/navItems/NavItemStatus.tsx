import type { ReactNode } from 'react';

import { c } from 'ttag';

import { StatusBadge, StatusBadgeStatus } from '@proton/components/containers/layout/StatusBadge';

interface NavItemStatusProps {
    children: ReactNode;
}

/**
 * Lays out the status content of a recovery `SettingsNavItem`, typically a
 * `StatusBadge` followed by a `LastChanged`.
 */
export const NavItemStatus = ({ children }: NavItemStatusProps) => {
    return (
        <span className="flex gap-3" style={{ alignItems: 'last baseline' }}>
            {children}
        </span>
    );
};

export const DisabledByAdministratorStatus = () => {
    return (
        <NavItemStatus>
            <StatusBadge status={StatusBadgeStatus.Off} text={c('Status').t`Off`} />
            <span className="color-weak">{c('Info').t`Disabled by administrator`}</span>
        </NavItemStatus>
    );
};
