import type { ReactNode } from 'react';

import { DashboardCard } from '@proton/atoms/DashboardCard/DashboardCard';
import clsx from '@proton/utils/clsx';

import IllustrationPlaceholder from '../illustration/IllustrationPlaceholder';

interface Props {
    /** Decorative (no title is passed to IllustrationPlaceholder): the message says what the state is */
    image: string;
    children: ReactNode;
    /**
     * `placeholder` (default): a bordered, empty-looking card for something not started yet, with a weak message.
     * `card`: a raised card, for a state with a result, styled by the caller (e.g. in success color).
     */
    variant?: 'placeholder' | 'card';
    className?: string;
}

/** A centered illustration and a one-line message, for the empty or "all good" state of a settings subpage */
export const SettingsIllustrationCard = ({ image, children, variant = 'placeholder', className }: Props) => {
    const content = (
        <IllustrationPlaceholder url={image} className="p-4 pb-10" illustrationClassName="max-w-full">
            <p className={clsx('m-0 text-center', variant === 'placeholder' && 'color-hint')}>{children}</p>
        </IllustrationPlaceholder>
    );

    if (variant === 'card') {
        return <DashboardCard className={className}>{content}</DashboardCard>;
    }

    return <div className={clsx('border rounded-xl', className)}>{content}</div>;
};
