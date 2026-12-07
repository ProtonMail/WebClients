import { useEffect } from 'react';

import { c } from 'ttag';

import clsx from '@proton/utils/clsx';

import { ReferralInvitesContextProvider } from '../../../../containers/referral/ReferralInvitesContext';
import Explanation from '../../../../containers/referral/drawer/Explanation';
import FAQ from '../../../../containers/referral/drawer/Faq';
import Footer from '../../../../containers/referral/drawer/Footer';
import { FriendsSection } from '../../../../containers/referral/drawer/FriendsSection';
import InviteShareLink from '../../../../containers/referral/drawer/InviteShareLink';
import { useReferralTelemetry } from '../../../../containers/referral/hooks/useReferralTelemetry';
import { useIsNgc } from '../../../../hooks/useIsNgc';
import type { SelectedDrawerOption } from '../DrawerView';
import DrawerView from '../DrawerView';
import DrawerAppScrollContainer from '../shared/DrawerAppScrollContainer';

const DrawerReferralView = () => {
    const { sendDrawerAppView } = useReferralTelemetry();
    const isNgc = useIsNgc();

    useEffect(() => {
        sendDrawerAppView();
    }, [sendDrawerAppView]);

    const tab: SelectedDrawerOption = {
        text: c('Referral').t`Invite friends. Get credits.`,
        value: 'referral',
        backgroundClass: !isNgc ? 'bg-lowered' : undefined,
    };

    return (
        <ReferralInvitesContextProvider>
            <DrawerView
                tab={tab}
                id="drawer-app-referral"
                className={clsx('drawer-referral-view', !isNgc && 'bg-lowered')}
            >
                <DrawerAppScrollContainer>
                    <Explanation />
                    <InviteShareLink />
                    <FriendsSection />
                    <FAQ />
                    <Footer />
                </DrawerAppScrollContainer>
            </DrawerView>
        </ReferralInvitesContextProvider>
    );
};

export default DrawerReferralView;
