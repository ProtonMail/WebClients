import type { ReactNode } from 'react';

import { Button } from '@proton/atoms/Button/Button';
import { CircleLoader } from '@proton/atoms/CircleLoader/CircleLoader';
import type { IconComponentProps } from '@proton/icons/component';
import { IcCheckmark } from '@proton/icons/icons/IcCheckmark';
import clsx from '@proton/utils/clsx';

import { LabelAndDescription } from '../LabelAndDescription/LabelAndDescription';
import { TruncatedTextWithTooltip } from '../TruncatedTextWithTooltip/TruncatedTextWithTooltip';

import './OptionButton.scss';

export interface OptionButtonProps {
    showIcon: boolean;
    label: string;
    description?: string;
    onClick: () => void;
    Icon?: (props: Pick<IconComponentProps, 'size' | 'style'>) => ReactNode;
    LabelIcon?: (props: Pick<IconComponentProps, 'size' | 'style'>) => ReactNode;
    iconSize?: IconComponentProps['size'];
    loading?: boolean;
    role?: string;
    ariaSelected?: boolean;
    ariaPressed?: boolean;
    iconOnTheRight?: boolean;
    className?: string;
    disabled?: boolean;
    rightContent?: React.ReactNode;
    variant?: 'default' | 'menu';
    size?: 'medium' | 'large';
}

const CheckComponent = ({
    showIcon,
    Icon,
    iconSize,
    iconOnTheRight,
    loading,
}: {
    showIcon: boolean;
    Icon?: (props: Pick<IconComponentProps, 'size' | 'style'>) => ReactNode;
    iconSize?: IconComponentProps['size'];
    iconOnTheRight?: boolean;
    loading?: boolean;
}) => {
    return (
        <div
            className={clsx(
                'flex items-center justify-center w-custom min-w-custom w-4',
                iconOnTheRight ? 'ml-2' : 'mr-2'
            )}
            style={{ '--w-custom': '2rem', '--min-w-custom': '2rem' }}
        >
            {loading ? (
                <CircleLoader />
            ) : (
                showIcon && Icon && <Icon size={iconSize ?? 5} style={{ color: 'var(--text-weak)' }} />
            )}
        </div>
    );
};

export const OptionButton = ({
    showIcon,
    label,
    description,
    onClick,
    Icon = IcCheckmark,
    LabelIcon,
    iconSize,
    loading,
    role,
    ariaSelected,
    ariaPressed,
    iconOnTheRight = false,
    className,
    disabled = false,
    rightContent,
    variant = 'default',
    size = 'medium',
}: OptionButtonProps) => {
    const labelContent = description ? (
        <LabelAndDescription
            label={label}
            description={description}
            labelColor={showIcon ? 'color-norm' : 'color-weak'}
            descriptionColor={showIcon ? 'color-norm' : 'color-weak'}
            size="medium"
        />
    ) : (
        <TruncatedTextWithTooltip label={label} className="mr-4" />
    );

    const labelIcon = LabelIcon && <LabelIcon size={iconSize ?? 5} style={{ color: 'var(--text-weak)' }} />;

    // The label only has to fill the row when something is rendered after it, so that the trailing
    // content lands on the far edge. Left content-sized otherwise.
    const labelFillsRow = Boolean(description || iconOnTheRight || rightContent);

    return (
        <Button
            className={clsx(
                'option-button flex items-center justify-start flex-nowrap text-rg meet-font-weight rounded-lg',
                variant === 'menu' && 'option-button-menu',
                size === 'large' && 'option-button-large',
                className
            )}
            onClick={onClick}
            shape="ghost"
            role={role}
            aria-selected={ariaSelected}
            aria-pressed={ariaPressed}
            disabled={disabled}
        >
            {!iconOnTheRight && (
                <CheckComponent showIcon={showIcon} Icon={Icon} iconSize={iconSize} loading={loading} />
            )}
            {labelFillsRow ? (
                <div className={clsx('flex items-center flex-nowrap gap-2 flex-1 min-w-0', description && 'p-3')}>
                    {labelIcon}
                    <div className="flex flex-column flex-nowrap flex-1 min-w-0 text-left">{labelContent}</div>
                </div>
            ) : (
                <div className="flex items-center flex-nowrap gap-2">
                    {labelIcon}
                    {labelContent}
                </div>
            )}
            {iconOnTheRight && <CheckComponent showIcon={showIcon} Icon={Icon} iconSize={iconSize} loading={loading} />}
            {rightContent}
        </Button>
    );
};
