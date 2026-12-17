import { differenceInDays, format, startOfDay } from 'date-fns';
import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { APPS, APP_UPSELL_REF_PATH, MAIL_UPSELL_PATHS, UPSELL_COMPONENT } from '@proton/shared/lib/constants';
import { getUpsellRef } from '@proton/shared/lib/helpers/ref';
import { dateLocale } from '@proton/shared/lib/i18n';
import clsx from '@proton/utils/clsx';

import TopBanner from '../../topBanners/TopBanner';
import { freeTrialUpgradeClick } from '../openExternalLink';
import { FIRST_REMINDER_DAYS, SECOND_REMINDER_DAYS, THIRD_REMINDER_DAYS } from './constants';
import useInboxFreeTrial from './useInboxFreeTrial';

const UpgradeButton = () => {
    const upsellRef = getUpsellRef({
        app: APP_UPSELL_REF_PATH.INBOX_DESKTOP_REF_PATH,
        component: UPSELL_COMPONENT.MODAL,
        feature: MAIL_UPSELL_PATHS.TRIAL_BANNER,
    });

    return (
        <Button
            shape="underline"
            onClick={() => freeTrialUpgradeClick(upsellRef, APPS.PROTONMAIL)}
            className="py-0 align-baseline"
            data-testid="inbox-desktop-upgrade-free-trial-banner-button"
        >{c('Action').t`Upgrade Now`}</Button>
    );
};

const getTopBannerMessage = (daysDifference: number, endDate: Date) => {
    const upgradeButton = <UpgradeButton key="upgrade-button" />;

    if (daysDifference === FIRST_REMINDER_DAYS) {
        const formattedEndDate = format(endDate, 'MMMM dd yyyy', { locale: dateLocale });
        return c('Action').jt`Your desktop app free trial ends on ${formattedEndDate}. ${upgradeButton}`;
    } else if (daysDifference === SECOND_REMINDER_DAYS) {
        return c('Action').jt`Your desktop app free trial ends in 5 days. ${upgradeButton}`;
    } else if (daysDifference === THIRD_REMINDER_DAYS) {
        return c('Action').jt`Your desktop app free trial ends in 2 days. ${upgradeButton}`;
    }

    return undefined;
};

const InboxDesktopFreeTrialTopBanner = ({ className }: { className?: string }) => {
    const { freeTrialDates, firstLogin, updateReminderFlag, displayReminder } = useInboxFreeTrial();
    const today = startOfDay(new Date());

    // Do not display if first reminder or no reminders to display
    if (firstLogin || !displayReminder) {
        return null;
    }
    // Do not display if the dates are missing
    else if (!freeTrialDates || !freeTrialDates.Value?.trialEndDate) {
        return null;
    }

    const endDate = startOfDay(new Date(freeTrialDates.Value.trialEndDate));
    const daysDifference = differenceInDays(endDate, today);
    const message = getTopBannerMessage(daysDifference, new Date(freeTrialDates.Value.trialEndDate));

    if (!message) {
        return null;
    }

    const handleClose = () => {
        updateReminderFlag({
            first: daysDifference <= FIRST_REMINDER_DAYS,
            second: daysDifference <= SECOND_REMINDER_DAYS,
            third: daysDifference <= THIRD_REMINDER_DAYS,
        });
    };

    return (
        <TopBanner
            onClose={handleClose}
            className={clsx('bg-info', className)}
            data-testid="inbox-desktop-free-trial-banner"
        >
            {message}
        </TopBanner>
    );
};

export default InboxDesktopFreeTrialTopBanner;
