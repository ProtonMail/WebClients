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
import { usePreferredPlansMap } from '@proton/payments-hooks/ui/hooks/usePreferredPlansMap';
import { PLANS, PLAN_NAMES } from '@proton/payments/core/constants';
import { APPS, DRIVE_APP_NAME } from '@proton/shared/lib/constants';
import humanSize from '@proton/shared/lib/helpers/humanSize';

import DashboardUpgradePlanButton from '../../shared/DashboardDownloadSection/DashboardUpgradePlanButton';
import DriveDownloadSection from './DriveDownloadSection/DriveDownloadSection';
import DriveGetMoreSection from './DriveGetMoreSection/DriveGetMoreSection';

const DriveDownloadAndInfoSection = () => {
    const [user] = useUser();
    const { plansMap, plansMapLoading } = usePreferredPlansMap();

    const plan = PLANS.BUNDLE;
    const [canOfferBundle, loadingCanOfferBundle] = useCanOfferPlanForMissingApp(APPS.PROTONDRIVE, plan);

    if (loadingCanOfferBundle || plansMapLoading) {
        return <Loader />;
    }

    const upgradeButton = <DashboardUpgradePlanButton plan={plan} key="upgrade-button" />;

    const planName = PLAN_NAMES[plan];
    const planMaxSpace = humanSize({ bytes: plansMap[plan]?.MaxSpace ?? 536870912000, unit: 'GB', fraction: 0 });
    const downloadsSubtitle = canOfferBundle
        ? c('Title')
              .jt`Get ${planMaxSpace} storage for your files, photos and documents with ${planName}. ${upgradeButton}`
        : c('Title').t`Manage files across devices on Windows, Mac, Android, and iOS.`;

    return (
        <DashboardGrid columns={2}>
            <DashboardGridSection position="header-left">
                <DashboardGridSectionHeader
                    title={getDownloadAppText(DRIVE_APP_NAME)}
                    subtitle={user.canPay ? downloadsSubtitle : null}
                />
            </DashboardGridSection>
            <DashboardGridSection position="content-left">
                <DriveDownloadSection />
            </DashboardGridSection>
            <DashboardGridSection position="header-right">
                <DashboardGridSectionHeader title={c('Title').t`Get more from your cloud storage`} />
            </DashboardGridSection>
            <DashboardGridSection position="content-right">
                <DriveGetMoreSection />
            </DashboardGridSection>
        </DashboardGrid>
    );
};

export default DriveDownloadAndInfoSection;
