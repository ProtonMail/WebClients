import type { ComponentPropsWithoutRef } from 'react';

import clsx from '@proton/utils/clsx';
import isBetween from '@proton/utils/isBetween';

import './Meter.scss';

interface Props extends ComponentPropsWithoutRef<'div'> {
    /** whether or not the meter should be thin */
    thin?: boolean;
    /** whether or not the meter should be squared */
    squared?: boolean;
    /**
     * Names the meter for screen readers, which announce it with its value; it isn't displayed. A meter needs a name:
     * this label, `aria-label` or `aria-labelledby`, unless it's `aria-hidden`.
     */
    label?: string;
    min?: number;
    low?: number;
    high?: number;
    max?: number;
    optimum?: number;
    value?: number;
}

enum MeterValue {
    Optimum = 0,
    Min = 0,
    Low = 50,
    High = 80,
    Max = 100,
}

const { Optimum, Min, Low, High, Max } = MeterValue;

export const getMeterColor = (
    value: number,
    optimum: number = Optimum,
    min: number = Min,
    low: number = Low,
    high: number = High,
    max: number = Max
) => {
    const isLow = isBetween(value, min, low);
    const isMid = isBetween(value, low, high);
    const isHigh = isBetween(value, high, max) || value >= max;

    if (isBetween(optimum, min, low)) {
        if (isHigh) {
            return 'danger';
        }
        if (isMid) {
            return 'warning';
        }
        if (isLow) {
            return 'success';
        }
    }

    if (isBetween(optimum, low, high)) {
        if (isHigh) {
            return 'warning';
        }
        if (isMid) {
            return 'success';
        }
        if (isLow) {
            return 'warning';
        }
    }

    if (isBetween(optimum, high, max) || optimum === max) {
        if (isHigh) {
            return 'success';
        }
        if (isMid) {
            return 'warning';
        }
        if (isLow) {
            return 'danger';
        }
    }

    // eslint-disable-next-line no-console
    console.error(
        `Misuse of getMeterColor, verify values provided for value (${value}), optimum (${optimum}), min (${min}), max (${max}), low (${low}), high (${high})`
    );

    return 'danger';
};

export const Meter = ({
    thin = false,
    squared = false,
    label,
    min = Min,
    max = Max,
    value = 0,
    id,
    className,
    ...rest
}: Props) => (
    <div
        id={id}
        className={clsx(['meter-bar', thin && 'is-thin', squared && 'is-squared', className])}
        // A native <meter> can't be styled like this bar
        // eslint-disable-next-line jsx-a11y/prefer-tag-over-role
        role="meter"
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-label={label}
        {...rest}
    >
        <div
            className={clsx(['meter-bar-thumb w-custom', `meter-bar-thumb--${getMeterColor(value)}`, 'mr-auto'])}
            style={{ '--w-custom': `${Math.ceil((value / max) * 100)}%` }}
        />
    </div>
);
