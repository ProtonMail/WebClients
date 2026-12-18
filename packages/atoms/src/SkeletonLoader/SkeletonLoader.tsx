import type { CSSProperties, ComponentPropsWithoutRef } from 'react';

import clsx from '@proton/utils/clsx';

import './SkeletonLoader.scss';

export type SkeletonLoaderRadius = 'sm' | 'md' | 'xl';

const radiusClassNames: Record<SkeletonLoaderRadius, string> = {
    sm: 'rounded-sm',
    md: 'rounded',
    xl: 'rounded-xl',
};

export interface Props extends ComponentPropsWithoutRef<'div'> {
    width?: string | number;
    height?: string | number;
    className?: string;
    style?: CSSProperties;
    index?: number;
    /** Corner radius. Defaults to `sm`. */
    rounded?: SkeletonLoaderRadius;
}

export const SkeletonLoader = ({ width, height, className, style, index, rounded = 'sm', ...rest }: Props) => {
    return (
        <div
            aria-hidden="true"
            data-testid="skeleton-loader"
            className={clsx(
                'skeleton-loader',
                !!width && 'w-custom',
                !!height && 'h-custom',
                !!rest.children && 'skeleton-loader--with-children',
                radiusClassNames[rounded],
                className
            )}
            style={{
                '--w-custom': width,
                '--h-custom': height,
                '--index': index,
                ...style,
            }}
            {...rest}
        />
    );
};
