import { c } from 'ttag';

import { ButtonLike } from '@proton/atoms/Button/ButtonLike';
import type { PromotionButtonProps } from '@proton/components/components/button/PromotionButton/PromotionButton';
import SettingsLink from '@proton/components/components/link/SettingsLink';
import clsx from '@proton/utils/clsx';

import type { IconName } from '../../components/LumoIcon/LumoIcon';
import { LumoIcon } from '../../components/LumoIcon/LumoIcon';
import { LUMO_UPGRADE_TRIGGER_CLASS } from '../../constants';

interface BasicUpgradeButtonProps extends PromotionButtonProps<typeof ButtonLike> {
    // responsive?: boolean;
    className?: string;
    buttonText?: string;
    /** Icon shown before the text. */
    iconName?: IconName;
    path?: string;
    onClick?: () => void;
}

/**
 * Basic Upgrade button
 * Used for main CTAs in error components
 * Supports both path navigation (via SettingsLink) and onClick handlers
 */
const BasicUpgradeButton = ({ className, buttonText, iconName, path, onClick, ...props }: BasicUpgradeButtonProps) => {
    const text = buttonText || c('collider_2025: Link').t`Upgrade`;
    const content = iconName ? (
        <span className="inline-flex flex-nowrap items-center justify-center gap-2">
            <LumoIcon name={iconName} size={16} className="shrink-0" aria-hidden="true" />
            {text}
        </span>
    ) : (
        text
    );
    const baseClassName = clsx(`shrink-0`, LUMO_UPGRADE_TRIGGER_CLASS, className);
    const baseProps = {
        shape: 'solid' as const,
        color: 'norm' as const,
        size: 'medium' as const,
        ...props,
    };

    // If path is provided, use SettingsLink for navigation
    if (path) {
        return (
            <ButtonLike as={SettingsLink} path={path} className={baseClassName} {...baseProps}>
                {content}
            </ButtonLike>
        );
    }

    // Otherwise, use regular button with onClick
    return (
        <ButtonLike as="button" onClick={onClick} className={baseClassName} {...baseProps}>
            {content}
        </ButtonLike>
    );
};

export default BasicUpgradeButton;
