import type { ElementType, ReactNode } from 'react';

import type { PolymorphicPropsWithoutRef } from '@proton/react-polymorphic-types';
import clsx from '@proton/utils/clsx';

import './DashboardGrid.scss';

interface DashboardGridOwnProps {
    columns?: number;
}

export type DashboardGridProps<E extends ElementType> = PolymorphicPropsWithoutRef<DashboardGridOwnProps, E>;

const defaultElement = 'section';

interface DashboardGridSectionProps {
    children: ReactNode;
    position?:
        | 'header-left'
        | 'header-center'
        | 'header-right'
        | 'content-left'
        | 'content-center'
        | 'content-right'
        | 'footer-left'
        | 'footer-center'
        | 'footer-right';
    spanAll?: 'header' | 'content' | 'footer';
}

export const DashboardGridSection = ({ children, position, spanAll }: DashboardGridSectionProps) => {
    return (
        <div
            className={clsx(
                'DashboardGrid-Section h-full w-full',
                position && `DashboardGrid-Section-${position}`,
                spanAll && `DashboardGrid-Section-${spanAll}-span-all`
            )}
        >
            {children}
        </div>
    );
};

export const DashboardGridSectionCta = ({ children }: { children: ReactNode }) => {
    return <div className="DashboardGrid-SectionCta lg:shrink-0">{children}</div>;
};

export const DashboardGridSectionTitle = ({
    children,
    center,
    cta,
    className,
    headingLevel = 2,
}: {
    children: ReactNode;
    center?: ReactNode;
    cta?: ReactNode;
    className?: string;
    /** h3 for a section inside a page section that already has its own h2 */
    headingLevel?: 2 | 3;
}) => {
    const Heading = headingLevel === 3 ? 'h3' : 'h2';
    return (
        <div
            className={clsx(
                'DashboardGrid-SectionTitle flex gap-2 lg:flex-nowrap justify-space-between items-baseline',
                className
            )}
        >
            <Heading className="text-lg text-semibold m-0">{children}</Heading>
            {center && <div>{center}</div>}
            {cta && <DashboardGridSectionCta>{cta}</DashboardGridSectionCta>}
        </div>
    );
};

export const DashboardGridSectionSubtitle = ({ children }: { children: ReactNode }) => {
    return <p className="DashboardGrid-SectionSubtitle m-0 color-weak text-rg">{children}</p>;
};

export const DashboardGridSectionHeader = ({
    title,
    subtitle,
    className,
    titleClassName,
    center,
    cta,
    headingLevel,
}: {
    title: ReactNode;
    subtitle?: ReactNode;
    className?: string;
    titleClassName?: string;
    center?: ReactNode;
    cta?: ReactNode;
    /** h3 for a section inside a page section that already has its own h2 */
    headingLevel?: 2 | 3;
}) => {
    return (
        <div
            className={clsx(
                'DashboardGrid-SectionHeader flex gap-2 lg:flex-nowrap justify-space-between items-center',
                className
            )}
        >
            <div className="flex flex-column gap-1">
                <DashboardGridSectionTitle className={titleClassName} headingLevel={headingLevel}>
                    {title}
                </DashboardGridSectionTitle>
                {subtitle && <DashboardGridSectionSubtitle>{subtitle}</DashboardGridSectionSubtitle>}
            </div>
            {center && <div>{center}</div>}
            {cta && <DashboardGridSectionCta>{cta}</DashboardGridSectionCta>}
        </div>
    );
};

export const DashboardGrid = <E extends ElementType = typeof defaultElement>({
    className,
    as,
    children,
    columns,
}: DashboardGridProps<E>) => {
    const Element: ElementType = as || defaultElement;
    const validatedColumns = columns && columns > 5 ? 5 : columns;

    return (
        <Element
            className={clsx(
                'DashboardGrid mb-4',
                className,
                validatedColumns ? `DashboardGrid-columns-${validatedColumns}` : undefined
            )}
        >
            {children}
        </Element>
    );
};
