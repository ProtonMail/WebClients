import type { Ref } from 'react';
import { forwardRef } from 'react';

import clsx from '@proton/utils/clsx';

import { Button, type ButtonProps } from '../Button/Button';

interface Props extends ButtonProps {
    title?: string;
    className?: string;
}

const FloatingButtonBase = ({ children, title, className, ...rest }: Props, ref: Ref<HTMLButtonElement>) => {
    return (
        <Button color="norm" className={clsx(['fab flex', className])} ref={ref} {...rest}>
            {children}
        </Button>
    );
};

export const FloatingButton = forwardRef<HTMLButtonElement, Props>(FloatingButtonBase);
