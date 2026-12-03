import { type CSSProperties, type ReactNode, useId } from 'react';

import { Button } from '@proton/atoms/Button/Button';
import { CircleLoader } from '@proton/atoms/CircleLoader/CircleLoader';
import type { PopperPlacement } from '@proton/atoms/Popper/interface';
import type { RefObjectReact18Compat } from '@proton/atoms/helpers/RefObjectReact18Compat';
import type { IconComponentProps } from '@proton/icons/component';
import type { IconSize } from '@proton/icons/types';
import clsx from '@proton/utils/clsx';

import { ConditionalTooltip } from '../ConditionalTooltip/ConditionalTooltip';

import './CircleButton.scss';

type CircleButtonVariant = 'default' | 'active' | 'danger' | 'transparent' | 'highlight';
type IndicatorStatus = 'warning' | 'default' | 'success' | 'danger';

interface CircleButtonProps {
    IconComponent: (props: Pick<IconComponentProps, 'viewBox' | 'size'>) => ReactNode;
    onClick?: () => void;
    onPointerEnter?: () => void;
    onFocus?: () => void;
    className?: string;
    indicatorContent?: string | ReactNode;
    indicatorStatus?: IndicatorStatus;
    indicatorDescription?: string;
    iconViewPort?: string;
    variant?: CircleButtonVariant;
    ariaLabel?: string;
    ariaPressed?: boolean;
    ariaExpanded?: boolean;
    ariaHasPopup?: React.AriaAttributes['aria-haspopup'];
    noBorder?: boolean;
    overMedia?: boolean;
    tooltipTitle?: string;
    tooltipDisabled?: boolean;
    tooltipClassName?: string;
    tooltipPlacement?: PopperPlacement;
    anchorRef?: RefObjectReact18Compat<HTMLButtonElement>;
    size?: IconSize;
    buttonStyle?: CSSProperties;
    disabled?: boolean;
    loading?: boolean;
}

export const CircleButton = ({
    IconComponent,
    onClick,
    onPointerEnter,
    onFocus,
    className,
    indicatorContent,
    indicatorStatus = 'default',
    indicatorDescription,
    iconViewPort,
    variant = 'default',
    ariaLabel,
    ariaPressed,
    ariaExpanded,
    ariaHasPopup,
    noBorder = true,
    overMedia = false,
    tooltipTitle,
    tooltipDisabled = false,
    tooltipClassName,
    tooltipPlacement,
    anchorRef,
    size = 6,
    buttonStyle,
    disabled = false,
    loading = false,
}: CircleButtonProps) => {
    const indicatorDescriptionId = useId();

    const getToggleIcon = () => {
        if (loading) {
            return (
                <CircleLoader
                    className="w-custom h-custom"
                    style={{ '--w-custom': '1.5rem', '--h-custom': '1.5rem', '--stroke-width': 1.3 }}
                />
            );
        }

        return <IconComponent viewBox={iconViewPort} size={size} />;
    };

    return (
        <ConditionalTooltip
            title={tooltipTitle}
            placement={tooltipPlacement}
            tooltipClassName={clsx('meet-tooltip bg-strong color-norm', tooltipClassName)}
            tooltipStyle={{ '--meet-tooltip-bg': 'var(--background-strong)' }}
            isOpen={tooltipTitle && !tooltipDisabled ? undefined : false}
            openDelay={750}
            closeDelay={0}
            focusVisibleOnly
        >
            <Button
                className={clsx(
                    'circle-button',
                    `circle-button-${variant}`,
                    'user-select-none color-norm rounded-full gap-2 relative',
                    noBorder && 'border-none',
                    overMedia && 'circle-button-over-media',
                    className
                )}
                onClick={() => {
                    if (!loading) {
                        onClick?.();
                    }
                }}
                onPointerEnter={onPointerEnter}
                onFocus={onFocus}
                aria-label={ariaLabel}
                aria-pressed={ariaPressed}
                aria-expanded={ariaExpanded}
                aria-haspopup={ariaHasPopup}
                aria-describedby={indicatorDescription ? indicatorDescriptionId : undefined}
                ref={anchorRef}
                style={buttonStyle}
                aria-disabled={loading || undefined}
                disabled={disabled}
            >
                {getToggleIcon()}
                {indicatorContent && (
                    <div
                        className={clsx(
                            'indicator rounded-full flex justify-center items-center absolute h-custom w-custom top-custom right-custom',
                            `indicator-${indicatorStatus}`
                        )}
                        style={{
                            '--top-custom': '-0.25rem',
                            '--right-custom': '-0.25rem',
                            '--w-custom': '1.5rem',
                            '--h-custom': '1.5rem',
                            fontSize: '0.5625rem',
                        }}
                    >
                        {indicatorContent}
                    </div>
                )}
                {indicatorDescription && (
                    <span id={indicatorDescriptionId} className="sr-only">
                        {indicatorDescription}
                    </span>
                )}
            </Button>
        </ConditionalTooltip>
    );
};
