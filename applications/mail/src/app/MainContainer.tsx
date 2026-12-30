import type { FunctionComponent } from 'react';
import { useEffect, useRef } from 'react';
import { Route, Switch } from 'react-router-dom';

import { logger } from '@protontech/logger';

import EasySwitchStoreInitializer from '@proton/activation/src/logic/EasySwitchStoreInitializer';
import EasySwitchStoreProvider from '@proton/activation/src/logic/StoreProvider';
import { useConfig } from '@proton/app-context/useConfig';
import ApiModalsHVUpsell from '@proton/components/containers/api/ApiModalsHVUpsell';
import { useEventNotifier } from '@proton/components/containers/eventNotifier/useEventNotifier';
import ModalsChildren from '@proton/components/containers/modals/Children';
import { DrawerThemeInjector } from '@proton/components/containers/themes/ThemeInjector';
import { QuickSettingsRemindersProvider } from '@proton/components/hooks/drawer/useQuickSettingsReminders';
import useApiStatus from '@proton/components/hooks/useApiStatus';
import { useInboxDesktopEventLoopRefresh } from '@proton/components/hooks/useInboxDesktopEventLoopRefresh';
import { useInboxDesktopMetrics } from '@proton/components/hooks/useInboxDesktopMetrics';
import useOnline from '@proton/components/hooks/useOnline';
import { usePreventWasmLoading } from '@proton/components/hooks/usePreventWasmLoading';
import AssistantProvider from '@proton/llm/lib/providers/AssistantProvider';
import ComposerContainer from '@proton/mail-composer/containers/ComposerContainer';
import { MailContentRefProvider } from '@proton/mail-composer/hooks/useClickMailContent';
import SubscriptionModalProvider from '@proton/payments-ui/containers/payments/subscription/SubscriptionModalProvider';
import { EventNotifierLoopType } from '@proton/shared/lib/eventNotifier/interface';

import KeyTransparencyRemindersProvider from './components/keyTransparency/KeyTransparencyRemindersProvider';
import { ROUTE_MAIN } from './constants';
import { CheckAllRefProvider } from './containers/CheckAllRefProvider';
import EncryptedSearchProvider from './containers/EncryptedSearchProvider';
import { MailComposerHost } from './containers/MailComposerHost';
import { GlobalModalProvider } from './containers/globalModals/GlobalModalProvider';
import ChecklistsProvider from './containers/onboardingChecklist/provider/ChecklistsProvider';
import { MailDriveProvider } from './drive/MailDriveProvider';
import { useInboxDesktopHeartbeat } from './hooks/useInboxDesktopHeartbeat';
import { useMessageDeliveryDelayMetric } from './metrics/messageDelivery/useMessageDeliveryDelayMetric';
import MailAppShell from './router/MailAppShell';
import { extraThunkArguments } from './store/thunk';

// Every one of these loops is consumed through the event loop Mail runs.
const EVENT_NOTIFIER_LOOP_TYPES: EventNotifierLoopType[] = [
    EventNotifierLoopType.Mail,
    EventNotifierLoopType.Calendar,
    EventNotifierLoopType.Contacts,
    EventNotifierLoopType.Core,
    EventNotifierLoopType.Legacy,
];

const MainContainer: FunctionComponent = () => {
    const { APP_NAME } = useConfig();
    const mailContentRef = useRef<HTMLDivElement>(null);

    const apiStatus = useApiStatus();
    const onlineStatus = useOnline();

    useEffect(() => {
        const msg = onlineStatus ? 'Connected to network' : 'Disconnected from network';
        logger.debug(msg);
    }, [onlineStatus]);

    useEffect(() => {
        logger.debug(`API Status`, apiStatus);
    }, [apiStatus]);

    const { isPingOMaticEnabled, activeTransport } = useEventNotifier({
        types: EVENT_NOTIFIER_LOOP_TYPES,
        debug: logger.debug,
    });
    useMessageDeliveryDelayMetric({ isPingOMaticEnabled, activeTransport });

    useInboxDesktopHeartbeat();
    useInboxDesktopMetrics();
    useInboxDesktopEventLoopRefresh();

    usePreventWasmLoading();

    /**
     * @description React has an issue regarding DOM changed by Gtranslate from Chrome
     * The only part not tracked by React is the message view which is great.
     * Check MAILWEB-4981 to get more details.
     * Github issue: https://github.com/facebook/react/issues/11538
     */
    useEffect(() => {
        document.querySelector('body')?.setAttribute('translate', 'no');
        return () => {
            document.querySelector('body')?.removeAttribute('translate');
        };
    }, []);

    return (
        <GlobalModalProvider>
            <AssistantProvider>
                <QuickSettingsRemindersProvider>
                    <KeyTransparencyRemindersProvider>
                        <DrawerThemeInjector />
                        <ChecklistsProvider>
                            <EncryptedSearchProvider>
                                <MailContentRefProvider mailContentRef={mailContentRef}>
                                    <SubscriptionModalProvider app={APP_NAME}>
                                        <EasySwitchStoreProvider>
                                            <EasySwitchStoreInitializer>
                                                <MailComposerHost>
                                                    <MailDriveProvider>
                                                        <ComposerContainer>
                                                            <CheckAllRefProvider>
                                                                <ModalsChildren />
                                                                <ApiModalsHVUpsell api={extraThunkArguments.api} />

                                                                <Switch>
                                                                    <Route
                                                                        path={ROUTE_MAIN}
                                                                        render={() => (
                                                                            <MailAppShell ref={mailContentRef} />
                                                                        )}
                                                                    />
                                                                </Switch>
                                                            </CheckAllRefProvider>
                                                        </ComposerContainer>
                                                    </MailDriveProvider>
                                                </MailComposerHost>
                                            </EasySwitchStoreInitializer>
                                        </EasySwitchStoreProvider>
                                    </SubscriptionModalProvider>
                                </MailContentRefProvider>
                            </EncryptedSearchProvider>
                        </ChecklistsProvider>
                    </KeyTransparencyRemindersProvider>
                </QuickSettingsRemindersProvider>
            </AssistantProvider>
        </GlobalModalProvider>
    );
};

export default MainContainer;
