import { c } from 'ttag';

import { useUser } from '@proton/account/user/hooks';
import {
    DashboardGrid,
    DashboardGridSection,
    DashboardGridSectionHeader,
} from '@proton/atoms/DashboardGrid/DashboardGrid';
import { Loader } from '@proton/atoms/Loader/Loader';
import { useCanOfferPlanForMissingApp } from '@proton/payments-hooks/ui/hooks/useCanOfferPlanForMissingApp';
import { PLANS, PLAN_NAMES } from '@proton/payments/core/constants';
import { APPS, CALENDAR_APP_NAME, MAIL_APP_NAME } from '@proton/shared/lib/constants';

import DashboardUpgradePlanButton from '../../shared/DashboardDownloadSection/DashboardUpgradePlanButton';
import MailDownloadSection from './MailDownloadSection/MailDownloadSection';
import { MailGetMoreSection } from './MailGetMoreSection/MailGetMoreSection';

export const MailDownloadAndInfoSection = () => {
    const [user] = useUser();
    const plan = PLANS.MAIL;
    const [canOfferMailPlus, loadingCanOfferMailPlus] = useCanOfferPlanForMissingApp(APPS.PROTONMAIL, plan);

    if (loadingCanOfferMailPlus) {
        return <Loader />;
    }

    const upgradeButton = <DashboardUpgradePlanButton plan={plan} key="upgrade-button" />;

    const mailPlusPlanName = PLAN_NAMES[plan];
    const downloadsSubtitle = canOfferMailPlus
        ? c('Title').jt`Get access to the desktop app with ${mailPlusPlanName}. ${upgradeButton}`
        : c('Title').t`Enjoy fast, seamless access to your emails with our dedicated apps.`;

    return (
        <DashboardGrid columns={2}>
            <DashboardGridSection position="header-left">
                <DashboardGridSectionHeader
                    title={c('Title').t`Download ${MAIL_APP_NAME} and ${CALENDAR_APP_NAME}`}
                    subtitle={user.canPay ? downloadsSubtitle : null}
                />
            </DashboardGridSection>
            <DashboardGridSection position="content-left">
                <MailDownloadSection />
            </DashboardGridSection>
            <DashboardGridSection position="header-right">
                <DashboardGridSectionHeader title={c('Title').t`Get more from your email`} />
            </DashboardGridSection>
            <DashboardGridSection position="content-right">
                <MailGetMoreSection />
            </DashboardGridSection>
        </DashboardGrid>
    );
};
