import type { ReactNode, Ref } from 'react';
import { Suspense, forwardRef, lazy, useEffect } from 'react';
import { useLocation } from 'react-router-dom';

import PasswordReminderTopBanner from '@proton/account-recovery/passwordReminder/PasswordReminderTopBanner';
import { SessionVerificationTopBanner } from '@proton/account-security/sessionVerification/SessionVerificationTopBanner';
import ContactsTabImportDropdown from '@proton/activation/src/components/ContactsTabImportDropdown/ContactsTabImportDropdown';
import DrawerApp from '@proton/components/components/drawer/DrawerApp';
import FeatureTour from '@proton/components/components/featureTour/FeatureTour';
import SmartBanner from '@proton/components/components/smartBanner/SmartBanner';
import PrivateAppContainer from '@proton/components/containers/app/PrivateAppContainer';
import DomainMxTopBanner from '@proton/components/containers/topBanners/DomainMxTopBanner';
import TopBanners from '@proton/components/containers/topBanners/TopBanners';
import DrawerContactModals from '@proton/contacts/drawer/DrawerContactModals';
import DrawerContactView from '@proton/contacts/drawer/DrawerContactView';
import { ADVANCED_SEARCH_OVERLAY_CLOSE_EVENT } from '@proton/mail-composer/constants';
import { useOnCompose, useOnMailTo } from '@proton/mail-composer/containers/ComposeProvider';
import { ComposeTypes } from '@proton/mail-composer/hooks/composer/useCompose';
import { selectHasFocusedComposer } from '@proton/mail-composer/store/composers/composerSelectors';
import { MESSAGE_ACTIONS } from '@proton/mail-message/constants';
import { OfferTopBanner } from '@proton/offers-delivery/components/OfferTopBanner';
import PassAliasesContainer from '@proton/pass/components/Drawer/PassAliases/PassAliasesContainer';
import PendingInvitationTopBanner from '@proton/settings/containers/pendingInvitations/PendingInvitationTopBanner';
import { APPS } from '@proton/shared/lib/constants';
import { isElectronMail } from '@proton/shared/lib/helpers/desktop';
import type { Recipient } from '@proton/shared/lib/interfaces/Address';

import { LumoFloatingPanelProvider } from '../../lumo/floating/LumoFloatingPanelProvider';
import LumoMailProvider from '../../lumo/provider/LumoMailProvider';
import { useMailDispatch, useMailSelector } from '../../store/hooks';
import { layoutActions } from '../../store/layout/layoutSlice';
import { selectAliasesOpenedFromSpotlight, selectLayoutIsExpanded } from '../../store/layout/layoutSliceSelectors';
import { trackAliasCreated } from '../../telemetry/byoeInboxCleanupEvents';
import MailQuickSettings from '../drawer/MailQuickSettings';
import MailSidebar from '../sidebar/MailSidebar';

const LazyInboxDesktopMailTop = lazy(() => import('@proton/components/containers/desktop/InboxDesktopMailTop'));
const DrawerLumoView = lazy(() => import('@proton/llm/lib/lumoAgent/ui/DrawerLumoView'));

interface Props {
    children: ReactNode;
}

const PrivateLayout = ({ children }: Props, ref: Ref<HTMLDivElement>) => {
    const location = useLocation();
    const dispatch = useMailDispatch();
    const onCompose = useOnCompose();
    const onMailTo = useOnMailTo();
    const isSidebarExpanded = useMailSelector(selectLayoutIsExpanded);
    const hasComposerInFocus = useMailSelector(selectHasFocusedComposer);
    const aliasesOpenedFromSpotlight = useMailSelector(selectAliasesOpenedFromSpotlight);

    const handleContactsCompose = async (emails: Recipient[], attachments: File[]) => {
        await onCompose({
            type: ComposeTypes.newMessage,
            action: MESSAGE_ACTIONS.NEW,
            referenceMessage: { data: { ToList: emails }, draftFlags: { initialAttachments: attachments } },
        });
    };

    // Only aliases created after opening Security center from the inbox cleanup's alias spotlight count for it
    const handleAliasCreated = () => {
        if (aliasesOpenedFromSpotlight) {
            trackAliasCreated();
        }
    };

    useEffect(() => {
        if (isSidebarExpanded) {
            dispatch(layoutActions.setSidebarExpanded(false));
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps -- autofix-eslint-CB42D1
    }, [location.pathname, location.hash]);

    const top = (
        <>
            {isElectronMail && (
                <Suspense fallback="">
                    <LazyInboxDesktopMailTop hasComposerInFocus={hasComposerInFocus} />
                </Suspense>
            )}
            <TopBanners app={APPS.PROTONMAIL}>
                <PendingInvitationTopBanner />
                <PasswordReminderTopBanner />
                <SessionVerificationTopBanner />
                <DomainMxTopBanner />
                <SmartBanner app={APPS.PROTONMAIL} />
                <OfferTopBanner />
            </TopBanners>
        </>
    );

    const content = (
        <PrivateAppContainer
            top={top}
            sidebar={<MailSidebar />}
            containerRef={ref}
            drawerApp={
                <DrawerApp
                    customAppSettings={<MailQuickSettings />}
                    lumoDrawerView={<DrawerLumoView />}
                    passAliasesView={<PassAliasesContainer onAliasCreated={handleAliasCreated} />}
                    contactsView={
                        <DrawerContactView
                            onCompose={handleContactsCompose}
                            onMailTo={onMailTo}
                            importDropdown={<ContactsTabImportDropdown />}
                        />
                    }
                    contactModals={<DrawerContactModals />}
                    // when catching click action from drawer close overlay
                    onContainerClick={() => {
                        document.dispatchEvent(new CustomEvent(ADVANCED_SEARCH_OVERLAY_CLOSE_EVENT));
                    }}
                />
            }
        >
            <FeatureTour />
            {children}
        </PrivateAppContainer>
    );

    // Mounted above the drawer so the Lumo conversation survives drawer tab switches, open/close and detach.
    // Always rendered, so the off-switch never remounts the layout; each provider gates its own Lumo setup.
    return (
        <LumoFloatingPanelProvider>
            <LumoMailProvider>{content}</LumoMailProvider>
        </LumoFloatingPanelProvider>
    );
};

export default forwardRef(PrivateLayout);
