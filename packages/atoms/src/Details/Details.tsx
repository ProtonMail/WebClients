import type { ComponentPropsWithRef, Ref } from 'react';
import { forwardRef, useRef } from 'react';

type Props = ComponentPropsWithRef<'details'>;

const DetailsBase = ({ children, className, onToggle, open, ...props }: Props, ref: Ref<HTMLDetailsElement>) => {
    const initialToggle = useRef(true);

    return (
        <details
            className={className}
            ref={ref}
            open={open}
            onToggle={(e) => {
                // onToggle is invoked even with the first mount if the details
                // are opened by default. We don't want that.
                if (initialToggle.current) {
                    initialToggle.current = false;
                    if (open) {
                        return;
                    }
                }
                onToggle?.(e);
            }}
            {...props}
        >
            {children}
        </details>
    );
};

export const Details = forwardRef<HTMLDetailsElement, Props>(DetailsBase);
