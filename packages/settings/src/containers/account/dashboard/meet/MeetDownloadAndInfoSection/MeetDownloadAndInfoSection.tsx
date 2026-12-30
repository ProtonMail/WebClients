import { c } from 'ttag';

import { useUser } from '@proton/account/user/hooks';
import {
    DashboardGrid,
    DashboardGridSection,
    DashboardGridSectionHeader,
} from '@proton/atoms/DashboardGrid/DashboardGrid';
import { Loader } from '@proton/atoms/Loader/Loader';
import { getDownloadAppText } from '@proton/components/containers/account/dashboard/shared/DashboardMoreInfoSection/helpers';
import { useCanOfferPlanForMissingApp } from '@proton/payments-hooks/ui/hooks/useCanOfferPlanForMissingApp';
import { PLANS, PLAN_NAMES } from '@proton/payments/core/constants';
import { APPS, MEET_APP_NAME } from '@proton/shared/lib/constants';

import DashboardUpgradePlanButton from '../../shared/DashboardDownloadSection/DashboardUpgradePlanButton';
import MeetDownloadSection from './MeetDownloadSection/MeetDownloadSection';

const MeetDownloadAndInfoSection = () => {
    const [user] = useUser();
    const plan = PLANS.MEET_BUSINESS;
    const [canOfferMeetBusiness, loadingCanOfferMeetBusiness] = useCanOfferPlanForMissingApp(APPS.PROTONMEET, plan);

    if (loadingCanOfferMeetBusiness) {
        return <Loader />;
    }

    const upgradeButton = <DashboardUpgradePlanButton plan={plan} key="upgrade-button" />;

    const planName = PLAN_NAMES[plan];
    const downloadsSubtitle = canOfferMeetBusiness
        ? c('Title').jt`Get unlimited meetings on all your devices with ${planName}. ${upgradeButton}`
        : undefined;

    return (
        <DashboardGrid columns={2}>
            <DashboardGridSection position="header-left">
                <DashboardGridSectionHeader
                    title={getDownloadAppText(MEET_APP_NAME)}
                    subtitle={user.canPay ? downloadsSubtitle : null}
                />
            </DashboardGridSection>
            <DashboardGridSection position="content-left">
                <MeetDownloadSection />
            </DashboardGridSection>
        </DashboardGrid>
    );
};

export default MeetDownloadAndInfoSection;
