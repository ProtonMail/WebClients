import type { ReactNode } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { ButtonLike } from '@proton/atoms/Button/ButtonLike';
import { ButtonGroup } from '@proton/atoms/ButtonGroup/ButtonGroup';
import { DashboardCard, DashboardCardContent } from '@proton/atoms/DashboardCard/DashboardCard';
import { DropdownMenu } from '@proton/atoms/Dropdown/DropdownMenu';
import { SimpleDropdown } from '@proton/atoms/Dropdown/SimpleDropdown';
import { Href } from '@proton/atoms/Href/Href';
import type { IconComponent } from '@proton/icons/component';
import { IcArrowOutSquare } from '@proton/icons/icons/IcArrowOutSquare';
import clsx from '@proton/utils/clsx';

interface Props {
    title: ReactNode;
    /** Plain-text title read with the Download button, for when `title` is not a string. Defaults to `title` if it is a string */
    srTitle?: string;
    link?: string;
    icon: IconComponent;
    /** Image URL of a 64×64 logo, shown instead of the icon */
    logo?: string;
    logoClassName?: string;
    items?: ReactNode[];
    onClick?: () => void;
    /** Shows an external link icon on the button, for links to a store or web page rather than a file */
    external?: boolean;
    /** `dashboard` renders a dashboard card, for pages in the settings card layout */
    variant?: 'bordered' | 'dashboard';
}

const DownloadClientCard = ({
    title,
    srTitle,
    link,
    items,
    icon: Icon,
    logo,
    logoClassName,
    onClick,
    external = false,
    variant = 'bordered',
}: Props) => {
    const isDashboard = variant === 'dashboard';
    // Only plain text goes inside the link, so a title holding its own links or buttons doesn't nest them
    const buttonTitle = srTitle ?? (typeof title === 'string' ? title : undefined);
    const downloadButton = (
        <ButtonLike
            as={Href}
            href={link}
            disabled={!link}
            onClick={onClick}
            // The button group keeps its own width
            fullWidth={isDashboard && !items}
        >
            {c('Action').t`Download`}
            {buttonTitle && <span className="sr-only">{buttonTitle}</span>}
            {external && <IcArrowOutSquare className="ml-1 shrink-0 rtl:mirror" />}
        </ButtonLike>
    );
    const content = (
        <>
            <span className="mb-2 flex">
                {logo ? (
                    <img src={logo} alt="" width={64} height={64} className={clsx('shrink-0', logoClassName)} />
                ) : (
                    <Icon size={15} className="shrink-0" />
                )}
            </span>
            <div className="mb-6 text-center">{title}</div>

            {!items ? (
                downloadButton
            ) : (
                <ButtonGroup>
                    {downloadButton}
                    <SimpleDropdown
                        icon
                        as={Button}
                        originalPlacement="bottom-end"
                        title={c('Title').t`Open actions dropdown`}
                    >
                        <DropdownMenu>{items}</DropdownMenu>
                    </SimpleDropdown>
                </ButtonGroup>
            )}
        </>
    );

    if (isDashboard) {
        return (
            <DashboardCard>
                <DashboardCardContent className="flex flex-column items-center justify-center h-full">
                    {content}
                </DashboardCardContent>
            </DashboardCard>
        );
    }

    return (
        <div
            className="border rounded-lg flex flex-column items-center justify-center min-w-custom p-8"
            style={{ '--min-w-custom': '13.5rem' }}
        >
            {content}
        </div>
    );
};

export default DownloadClientCard;
