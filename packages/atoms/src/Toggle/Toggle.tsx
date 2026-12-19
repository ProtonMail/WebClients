import type { ChangeEvent, DetailedHTMLProps, InputHTMLAttributes, Ref } from 'react';
import { forwardRef, useId } from 'react';

import type { IconComponent } from '@proton/icons/component';
import { IcCheckmark } from '@proton/icons/icons/IcCheckmark';
import { IcCross } from '@proton/icons/icons/IcCross';
import { useIsNgc } from '@proton/theme/NgcThemeProvider';
import clsx from '@proton/utils/clsx';

import { CircleLoader } from '../CircleLoader/CircleLoader';

export interface ToggleProps extends DetailedHTMLProps<InputHTMLAttributes<HTMLInputElement>, HTMLInputElement> {
    loading?: boolean;
}

const ToggleBase = (
    { id, className = '', checked = false, loading = false, onChange, disabled, title, children, ...rest }: ToggleProps,
    ref: Ref<HTMLInputElement>
) => {
    const generatedId = useId();
    const toggleId = id ?? generatedId;
    const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
        if (!disabled && onChange) {
            onChange(event);
        }
    };
    const isNGC = useIsNgc();
    const label = (Icon: IconComponent, condition: boolean) => {
        return (
            <span className="toggle-container-text" aria-hidden="true">
                <Icon alt="" size={4} className="toggle-container-img" />
                {condition && (
                    <span className="toggle-container-loader">
                        <CircleLoader />
                    </span>
                )}
            </span>
        );
    };
    return (
        <label
            className={clsx([children ? 'flex items-center flex-nowrap gap-2' : '', 'toggle-label', className])}
            htmlFor={toggleId}
            data-testid="toggle-switch"
            title={title}
        >
            <div
                className={clsx([
                    'toggle-container',
                    disabled && 'toggle-container--disabled',
                    checked && 'toggle-container--checked',
                    loading && 'toggle-container--loading',
                    isNGC && 'toggle-container--ngc',
                ])}
            >
                <input
                    disabled={loading || disabled}
                    id={toggleId}
                    onChange={handleChange}
                    type="checkbox"
                    className={clsx(['toggle-checkbox sr-only', className])}
                    checked={checked}
                    aria-busy={loading}
                    ref={ref}
                    {...rest}
                />
                {label(IcCross, loading && !checked)}
                {label(IcCheckmark, loading && checked)}
            </div>
            {children}
        </label>
    );
};

export const Toggle = forwardRef<HTMLInputElement, ToggleProps>(ToggleBase);
