import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { Tooltip } from '@proton/atoms/Tooltip/Tooltip';
import type { IconComponent } from '@proton/icons/component';
import { IcChevronRight } from '@proton/icons/icons/IcChevronRight';
import { IcInfoCircle } from '@proton/icons/icons/IcInfoCircle';

import './SettingsNavItem.scss';

interface ContentProps {
    icon: IconComponent;
    title: string;
    tooltip?: ReactNode;
    children?: ReactNode;
}

interface LinkProps extends ContentProps {
    to: string;
    onClick?: never;
}

interface ButtonProps extends ContentProps {
    onClick: () => void;
    to?: never;
}

interface StaticProps extends ContentProps {
    to?: never;
    onClick?: never;
}

type Props = LinkProps | ButtonProps | StaticProps;

const staticRowClassName =
    'settings-nav-item-grid grid items-center gap-2 md:gap-4 color-norm p-4 relative w-full text-left text-no-decoration';
const rowClassName = `${staticRowClassName} interactive-pseudo-inset interactive--no-background`;

const SettingsNavItemRow = ({
    to,
    onClick,
    children,
}: {
    to: string | undefined;
    onClick: (() => void) | undefined;
    children: ReactNode;
}) => {
    if (to !== undefined) {
        return (
            <Link to={to} className={rowClassName}>
                {children}
                <IcChevronRight size={5} className="shrink-0 color-disabled ml-auto rtl:mirror" />
            </Link>
        );
    }
    if (onClick) {
        return (
            <button type="button" className={rowClassName} onClick={onClick}>
                {children}
                <span />
            </button>
        );
    }
    return (
        <div className={staticRowClassName}>
            {children}
            <span />
        </div>
    );
};

const SettingsNavItem = (props: Props) => {
    const { icon: Icon, title, tooltip, children } = props;

    const inner = (
        <>
            <div className="shrink-0 color-weak">
                <Icon size={5} />
            </div>
            <div className="w-full grid grid-cols-1 lg:grid-cols-2 lg:gap-2 items-center">
                <div className="block text-semibold w-full inline-flex items-center gap-1 flex-wrap min-w-0">
                    {title}
                    {tooltip != null ? (
                        <Tooltip title={tooltip} originalPlacement="top" openDelay={0}>
                            <span className="inline-flex color-weak shrink-0 transition-opacity group-hover:opacity-100">
                                <IcInfoCircle alt="" size={4} />
                            </span>
                        </Tooltip>
                    ) : null}
                </div>
                <div className="block w-full">{children}</div>
            </div>
        </>
    );

    return (
        <div className="settings-nav-item w-full bg-elevated relative group-hover-opacity-container">
            <SettingsNavItemRow to={props.to} onClick={props.onClick}>
                {inner}
            </SettingsNavItemRow>
        </div>
    );
};

export default SettingsNavItem;
