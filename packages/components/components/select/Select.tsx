import type { DetailedHTMLProps, OptionHTMLAttributes, Ref, SelectHTMLAttributes } from 'react';
import { forwardRef, useState } from 'react';

import { IcChevronDownFilled } from '@proton/icons/icons/IcChevronDownFilled';
import clsx from '@proton/utils/clsx';
import generateUID from '@proton/utils/generateUID';

import ErrorZone from '../text/ErrorZone';

export interface OptionProps extends DetailedHTMLProps<OptionHTMLAttributes<HTMLOptionElement>, HTMLOptionElement> {
    value: string | number;
    text: string | number;
    group?: string;
    disabled?: boolean;
    key?: string;
}

const buildOptions = (options: OptionProps[] = [], keyPrefix = 'option') => {
    return options.map(({ key, text, ...rest }, index) => (
        <option key={key || `${keyPrefix}_${index}`} {...rest}>
            {text}
        </option>
    ));
};

const buildGroupedOptions = (options: OptionProps[] = []) => {
    const orphanOptions = options.filter((o: OptionProps) => !o.group);

    return (
        <>
            {buildOptions(orphanOptions)}
            {Object.entries(
                options.reduce<{ [key: string]: OptionProps[] }>((acc, option) => {
                    if (!option.group) {
                        return acc;
                    }

                    const { group } = option;
                    acc[group] = acc[group] || [];
                    acc[group].push(option);
                    return acc;
                }, {})
            ).map(([group, options], index) => {
                return (
                    // eslint-disable-next-line react/no-array-index-key
                    <optgroup key={`optionGroup_${index}`} label={group}>
                        {buildOptions(options, `optionGroup_${index}`)}
                    </optgroup>
                );
            })}
        </>
    );
};

export interface Props extends DetailedHTMLProps<SelectHTMLAttributes<HTMLSelectElement>, HTMLSelectElement> {
    ref?: Ref<HTMLSelectElement>; // override ref so that LegacyRef isn't used
    error?: string;
    isSubmitted?: boolean;
    size?: number;
    options: OptionProps[];
    loading?: boolean;
    classNameContainer?: string;
    placeholder?: string;
}

/**
 * @deprecated please use SelectTwo instead
 */
const Select = forwardRef<HTMLSelectElement, Props>(
    (
        {
            options,
            error,
            size = 1,
            className = '',
            multiple = false,
            loading = false,
            isSubmitted = false,
            classNameContainer,
            onChange,
            ...rest
        }: Props,
        ref
    ) => {
        const [isDirty, setIsDirty] = useState(false);
        const [uid] = useState(generateUID('select'));
        const hasError = error && (isDirty || isSubmitted);
        const hasGroup = options.some(({ group }) => group);

        return (
            <>
                <span className={clsx(['w-full flex flex-column', classNameContainer])}>
                    <span className="flex relative w-full">
                        <select
                            className={clsx('field w-full', className)}
                            size={size}
                            multiple={multiple}
                            disabled={loading || rest.disabled}
                            ref={ref}
                            {...rest}
                            onChange={(event) => {
                                setIsDirty(true);
                                onChange?.(event);
                            }}
                        >
                            {hasGroup ? buildGroupedOptions(options) : buildOptions(options)}
                        </select>
                        <IcChevronDownFilled className="absolute pointer-events-none right-icon" />
                    </span>

                    {hasError && <ErrorZone id={uid}>{error}</ErrorZone>}
                </span>
            </>
        );
    }
);

Select.displayName = 'Select';

export default Select;
