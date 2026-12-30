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
import { APPS, PASS_APP_NAME } from '@proton/shared/lib/constants';

import DashboardUpgradePlanButton from '../../shared/DashboardDownloadSection/DashboardUpgradePlanButton';
import PassDownloadSection from './PassDownloadSection/PassDownloadSection';
import PassGetMoreSection from './PassGetMoreSection/PassGetMoreSection';

const PassDownloadAndInfoSection = () => {
    const [user] = useUser();
    const plan = PLANS.PASS;
    const [canOfferPassPlus, loadingCanOfferPassPlus] = useCanOfferPlanForMissingApp(APPS.PROTONPASS, plan);

    if (loadingCanOfferPassPlus) {
        return <Loader />;
    }

    const upgradeButton = <DashboardUpgradePlanButton plan={plan} key="upgrade-button" />;

    const passPlusPlanName = PLAN_NAMES[plan];
    const downloadsSubtitle =
        canOfferPassPlus && !user.hasPassLifetime
            ? c('Title').jt`Strengthen your security on all your devices with ${passPlusPlanName}. ${upgradeButton}`
            : c('Title').t`Get the app on all your devices and enjoy safe, seamless access anywhere.`;

    return (
        <DashboardGrid columns={2}>
            <DashboardGridSection position="header-left">
                <DashboardGridSectionHeader
                    title={getDownloadAppText(PASS_APP_NAME)}
                    subtitle={user.canPay ? downloadsSubtitle : null}
                />
            </DashboardGridSection>
            <DashboardGridSection position="content-left">
                <PassDownloadSection />
            </DashboardGridSection>
            <DashboardGridSection position="header-right">
                <DashboardGridSectionHeader title={c('Title').t`Get more from your password manager`} />
            </DashboardGridSection>
            <DashboardGridSection position="content-right">
                <PassGetMoreSection />
            </DashboardGridSection>
        </DashboardGrid>
    );
};

export default PassDownloadAndInfoSection;
