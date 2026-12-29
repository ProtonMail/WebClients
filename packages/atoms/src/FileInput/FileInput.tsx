import type { ChangeEvent, DetailedHTMLProps, InputHTMLAttributes, ReactNode, Ref } from 'react';
import { forwardRef, useId } from 'react';

import type { ThemeColorUnion } from '@proton/colors/types';
import clsx from '@proton/utils/clsx';

import { ButtonLike, type ButtonLikeShape } from '../Button/ButtonLike';

interface Props extends Omit<
    DetailedHTMLProps<InputHTMLAttributes<HTMLInputElement>, HTMLInputElement>,
    'type' | 'value' | 'defaultValue'
> {
    children: ReactNode;
    id?: string;
    className?: string;
    onChange: (e: ChangeEvent<HTMLInputElement>) => void;
    disabled?: boolean;
    shape?: ButtonLikeShape;
    color?: ThemeColorUnion;
    pill?: boolean;
    loading?: boolean;
    icon?: boolean;
}

const FileInputBase = (
    { children, id: idProp, className, onChange, disabled, shape, color, pill, loading, icon, ...rest }: Props,
    ref: Ref<HTMLInputElement>
) => {
    const generatedId = useId();
    const id = idProp ?? generatedId;

    return (
        <ButtonLike
            as="label"
            htmlFor={id}
            className={clsx(className, 'relative')}
            disabled={disabled}
            shape={shape}
            color={color}
            pill={pill}
            loading={loading}
            icon={icon}
        >
            <input
                {...rest}
                id={id}
                type="file"
                className="sr-only"
                disabled={disabled}
                // Natively disabling the input while loading would drop the focus it got from choosing a file
                aria-disabled={loading || undefined}
                onClick={loading ? (event) => event.preventDefault() : rest.onClick}
                onChange={(event) => {
                    const input = event.currentTarget;
                    try {
                        onChange(event);
                    } finally {
                        // Reset the input so choosing the same file fires change again.
                        input.value = '';
                    }
                }}
                ref={ref}
            />
            {children}
        </ButtonLike>
    );
};

export const FileInput = forwardRef<HTMLInputElement, Props>(FileInputBase);
