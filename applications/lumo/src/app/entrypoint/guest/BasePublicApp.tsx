import { Route, BrowserRouter as Router, Switch } from 'react-router-dom';

import { SafeUserProvider } from '../../contexts/SafeUserContext';
import { ConversationProvider } from '../../providers/ConversationProvider';
import { DeviceSettingsProvider } from '../../providers/DeviceSettingsProvider';
import { IsGuestProvider } from '../../providers/IsGuestProvider';
import { LumoPlanProvider } from '../../providers/LumoPlanProvider';
import { LumoPlansBridge } from '../../providers/LumoPlansBridge';
import { UsageLimitsTierSync } from '../../providers/UsageLimitsTierSync';
import { LumoUpsellModalProvider } from '../../upsells/providers/LumoUpsellModalProvider';
import { AgentApp } from '../AgentApp';
import { AiPaperTrailApp } from '../AiPaperTrailApp';
import { InnerApp } from '../InnerApp';
import { LUMO_ROUTES } from '../lumoRoutes';

const BasePublicApp = () => {
    return (
        <DeviceSettingsProvider>
            <ConversationProvider>
                <IsGuestProvider isGuest={true}>
                    <LumoPlanProvider>
                        <LumoPlansBridge>
                            <SafeUserProvider>
                                <Router>
                                    <Switch>
                                        <Route exact path={LUMO_ROUTES.AI_PAPER_TRAIL}>
                                            <LumoUpsellModalProvider>
                                                <UsageLimitsTierSync />
                                                <AiPaperTrailApp />
                                            </LumoUpsellModalProvider>
                                        </Route>
                                        <Route path="/agent">
                                            <LumoUpsellModalProvider>
                                                <UsageLimitsTierSync />
                                                <AgentApp />
                                            </LumoUpsellModalProvider>
                                        </Route>
                                        <Route path="/guest">
                                            <LumoUpsellModalProvider>
                                                <UsageLimitsTierSync />
                                                <InnerApp />
                                            </LumoUpsellModalProvider>
                                        </Route>
                                    </Switch>
                                </Router>
                            </SafeUserProvider>
                        </LumoPlansBridge>
                    </LumoPlanProvider>
                </IsGuestProvider>
            </ConversationProvider>
        </DeviceSettingsProvider>
    );
};

export default BasePublicApp;
