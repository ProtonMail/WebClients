import type { FormEvent } from 'react';
import { useState } from 'react';

import type { InputProps } from '@proton/atoms/Input/Input';
import { InputField } from '@proton/atoms/InputField/InputField';

interface Props extends Omit<InputProps, 'onChange' | 'value' | 'min' | 'max'> {
    max?: number;
    min?: number;
    value: number | undefined;
    onChange: (value: number | undefined) => void;
    step?: number;
    isSubmitted?: boolean;
}

/**
 * Small helper to transform a string or a number into a string
 * For other type of arguments, return undefined
 */
const toString = (x: any) => (['number', 'string'].includes(typeof x) ? `${x}` : undefined);

const IntegerInput = ({ value, onChange, max, min, step, error, isSubmitted, ...rest }: Props) => {
    const [isDirty, setIsDirty] = useState(false);
    const visibleError = (isDirty || isSubmitted) && error;
    const minStr = toString(min);
    const maxStr = toString(max);
    const stepStr = toString(step) || '1';
    const intValue = parseInt(`${value}`, 10);

    return (
        <InputField
            type="number"
            error={visibleError}
            assistContainerClassName={visibleError ? undefined : 'hidden'}
            onChange={() => setIsDirty(true)}
            step={stepStr}
            min={minStr}
            max={maxStr}
            value={value === null || Number.isNaN(intValue) ? '' : intValue}
            onInput={({ currentTarget: target }: FormEvent<HTMLInputElement>) => {
                const { value: newValue, validity } = target;
                const isClear = validity.valid;
                // Prevent broken input on certain browsers since it allows to enter other characters than integer numbers
                if (newValue === '') {
                    const emptyOrOldValue = isClear ? undefined : value;
                    target.value = `${emptyOrOldValue || ''}`;
                    return onChange(emptyOrOldValue);
                }
                const newIntValue = parseInt(newValue, 10);
                if (
                    Number.isNaN(newIntValue) ||
                    (minStr && newIntValue < +minStr) ||
                    (maxStr && newIntValue > +maxStr)
                ) {
                    target.value = `${intValue}`;
                    return;
                }
                target.value = `${newIntValue}`;
                onChange(newIntValue);
            }}
            {...rest}
        />
    );
};

export default IntegerInput;
