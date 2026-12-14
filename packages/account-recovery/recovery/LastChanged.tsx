import type { ReactNode } from 'react';

import { format, isThisYear } from 'date-fns';
import { c } from 'ttag';

import { getDateFormatWithoutYear } from '@proton/shared/lib/helpers/time';
import { dateLocale } from '@proton/shared/lib/i18n';
import clsx from '@proton/utils/clsx';

const getLastChangedText = (formattedDate: string) => c('Status').t`Last changed ${formattedDate}`;
// Same string as above, with the date in its own element so visual tests can mask it
const getLastChangedContent = (formattedDate: ReactNode) => c('Status').jt`Last changed ${formattedDate}`;

interface Props {
    date: Date | null | undefined;
    className?: string;
    'data-testid'?: string;
}

export const LastChanged = ({ date, className, 'data-testid': dataTestId }: Props) => {
    if (!date) {
        return null;
    }

    // `dateLocale` carries the user's date and time format settings, so both of these follow
    // their preferences. Dates in the current year drop the year, e.g. "Aug 10" over "Aug 10, 2026".
    const formattedDate = format(date, isThisYear(date) ? getDateFormatWithoutYear(dateLocale) : 'PP', {
        locale: dateLocale,
    });
    // The tooltip always spells out the full date and time
    const formattedDateTime = format(date, 'PPp', { locale: dateLocale });

    return (
        <span
            className={clsx('text-sm color-weak', className)}
            data-testid={dataTestId}
            title={getLastChangedText(formattedDateTime)}
        >
            {getLastChangedContent(
                <span key="date" data-testid="last-changed:date">
                    {formattedDate}
                </span>
            )}
        </span>
    );
};
