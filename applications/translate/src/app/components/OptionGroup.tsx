import { useId } from 'react';

import { clsx } from 'clsx';

import './OptionGroup.scss';

interface Choice<V extends string> {
    value: V;
    label: string;
}

interface Props<V extends string> {
    label: string;
    value: V;
    choices: Choice<V>[];
    onChange: (value: V) => void;
    disabled?: boolean;
    hideLabel?: boolean;
    className?: string;
}

/** Native radio inputs keep keyboard and screen reader behaviour. */
export const OptionGroup = <V extends string>({
    label,
    value,
    choices,
    onChange,
    disabled,
    hideLabel = false,
    className,
}: Props<V>) => {
    const name = useId();

    return (
        <fieldset className={clsx('translate-option-group m-0 p-0 border-none', className)} disabled={disabled}>
            <legend className={hideLabel ? 'sr-only' : 'mb-1 lumo-label-small lumo-color-glyph-mid'}>{label}</legend>
            <div className="translate-option-group__choices flex flex-nowrap gap-1 p-1 radius-12">
                {choices.map((choice) => (
                    <label
                        key={choice.value}
                        className={clsx(
                            'translate-option-group__choice flex-1 flex items-center justify-center px-3 py-1 radius-8 lumo-label-medium text-nowrap',
                            choice.value === value
                                ? 'lumo-color-glyph lumo-bg-panel-elevated lumo-elevation-1'
                                : 'lumo-color-glyph-mid'
                        )}
                    >
                        <input
                            type="radio"
                            className="sr-only"
                            name={name}
                            value={choice.value}
                            checked={choice.value === value}
                            onChange={() => onChange(choice.value)}
                        />
                        {choice.label}
                    </label>
                ))}
            </div>
        </fieldset>
    );
};
