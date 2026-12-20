// import { Outlet, RouterProvider, createBrowserRouter } from 'react-router-dom';
import { Route, BrowserRouter as Router, Switch } from 'react-router-dom';

import { useConfig } from '@proton/app-context/useConfig';
import SubscriptionModalProvider from '@proton/payments-ui/containers/payments/subscription/SubscriptionModalProvider';

import { ChatRetentionEnforcer } from '../../components/ChatRetentionEnforcer';
import { ConversationIndexer } from '../../components/ConversationIndexer';
import { DesktopFeatureFlags } from '../../components/DesktopFeatureFlags';
import { SafeUserProvider } from '../../contexts/SafeUserContext';
import { ConversationProvider } from '../../providers/ConversationProvider';
import { DeviceSettingsProvider } from '../../providers/DeviceSettingsProvider';
import { IsGuestProvider } from '../../providers/IsGuestProvider';
import { LumoPlanProvider } from '../../providers/LumoPlanProvider';
import { LumoPlansBridge } from '../../providers/LumoPlansBridge';
import { OnboardingProvider } from '../../providers/OnboardingProvider';
import { ScheduleServiceProvider } from '../../providers/ScheduleServiceProvider';
import { UsageLimitsTierSync } from '../../providers/UsageLimitsTierSync';
import { LumoUpsellModalProvider } from '../../upsells/providers/LumoUpsellModalProvider';
import { InnerApp } from '../InnerApp';

export interface RouteParams {
    sessionId: string;
    conversationId: string;
}

const RouterContainer = () => {
    const { APP_NAME } = useConfig();

    return (
        <DeviceSettingsProvider>
            <SubscriptionModalProvider app={APP_NAME}>
                <OnboardingProvider>
                    <ConversationProvider>
                        <IsGuestProvider isGuest={false}>
                            <LumoPlanProvider>
                                <LumoPlansBridge>
                                    <ScheduleServiceProvider>
                                        <LumoUpsellModalProvider>
                                            <DesktopFeatureFlags />
                                            <UsageLimitsTierSync />
                                            <ChatRetentionEnforcer />
                                            <ConversationIndexer />
                                            <SafeUserProvider>
                                                <Router>
                                                    <Switch>
                                                        <Route path="/u/:sessionId">
                                                            <InnerApp />
                                                        </Route>
                                                    </Switch>
                                                </Router>
                                            </SafeUserProvider>
                                        </LumoUpsellModalProvider>
                                    </ScheduleServiceProvider>
                                </LumoPlansBridge>
                            </LumoPlanProvider>
                        </IsGuestProvider>
                    </ConversationProvider>
                </OnboardingProvider>
            </SubscriptionModalProvider>
        </DeviceSettingsProvider>
    );
};

export default RouterContainer;
