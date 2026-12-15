import React, { Suspense, lazy } from 'react';
import { Redirect, Route, BrowserRouter as Router, Switch, useRouteMatch } from 'react-router-dom';

import { c } from 'ttag';

import { Loader } from '@proton/atoms/Loader/Loader';
import { isDesktopEnvironment } from '@proton/lumo-api-client/core/desktop-tools';

import { ConversationDecrypting } from '../components/Conversation/ConversationDecrypting';
import { CodeOnboardingProvider } from '../features/codeOnboarding/CodeOnboardingProvider';
import { DesktopAppOnboardingProvider } from '../features/desktopAppOnboarding/DesktopAppOnboardingProvider';
import { DesktopOnboardingProvider } from '../features/desktopOnboarding/DesktopOnboardingProvider';
import { DebugViewLoader } from '../features/dev/DebugViewLoader';
import { useSkillsSync } from '../features/skills/useSkillsSync';
import { useLumoFlags } from '../hooks/useLumoFlags';
import { MainLayout } from '../layouts/MainLayout';
import { GhostChatProvider } from '../providers/GhostChatProvider';
import { useIsGuest } from '../providers/IsGuestProvider';
import { PandocProvider } from '../providers/PandocProvider';
import { LUMO_ROUTES } from './lumoRoutes';

const ConversationPage = lazy(() =>
    import('../layouts/ConversationPage').then((m) => ({ default: m.ConversationPage }))
);
const ProjectsView = lazy(() => import('../features/projects/ProjectsView').then((m) => ({ default: m.ProjectsView })));
const ProjectDetailView = lazy(() =>
    import('../features/projects/ProjectDetailView').then((m) => ({ default: m.ProjectDetailView }))
);
const ApiDocsPage = lazy(() => import('../features/api-docs/ApiDocsPage').then((m) => ({ default: m.ApiDocsPage })));
const AiPaperTrailView = lazy(() =>
    import('../features/aiPaperTrail/AiPaperTrailView').then((m) => ({ default: m.AiPaperTrailView }))
);
const AllChatsView = lazy(() => import('../features/allChats/AllChatsView').then((m) => ({ default: m.AllChatsView })));
const SchedulesView = lazy(() =>
    import('../features/schedules/SchedulesView').then((m) => ({ default: m.SchedulesView }))
);
const ScheduleHomeView = lazy(() =>
    import('../features/schedules/ScheduleHomeView').then((m) => ({ default: m.ScheduleHomeView }))
);
const CustomizeView = lazy(() =>
    import('../features/customize/CustomizeView').then((m) => ({ default: m.CustomizeView }))
);
const UploadSkillView = lazy(() =>
    import('../features/customize/UploadSkillView').then((m) => ({ default: m.UploadSkillView }))
);
const SkillDetailView = lazy(() =>
    import('../features/customize/SkillDetailView').then((m) => ({ default: m.SkillDetailView }))
);

const PageLoading = () => (
    // eslint-disable-next-line jsx-a11y/prefer-tag-over-role
    <div className="flex flex-column flex-1 items-center justify-center gap-4" role="status">
        <Loader size="medium" />
        <p className="m-0 lumo-color-glyph-mid">{c('collider_2025:Info').t`Loading…`}</p>
    </div>
);

export function InnerApp() {
    const { url } = useRouteMatch(); // either "/guest" or "/u/:sessionId"
    const {
        apiKeyManagement,
        imageTools,
        artifactsView,
        aiPaperTrailRoute,
        schedules,
        skills: showCustomize,
    } = useLumoFlags();
    const isGuest = useIsGuest();
    useSkillsSync();

    return (
        <PandocProvider>
            <DesktopOnboardingProvider>
                <Router basename={url}>
                    <DesktopAppOnboardingProvider>
                        <CodeOnboardingProvider>
                            <Switch>
                                {/* Standalone full-screen experience, rendered without the Lumo sidebar/header. */}
                                {aiPaperTrailRoute && (
                                    <Route exact path={LUMO_ROUTES.AI_PAPER_TRAIL}>
                                        <GhostChatProvider>
                                            <Suspense fallback={<PageLoading />}>
                                                <AiPaperTrailView />
                                            </Suspense>
                                        </GhostChatProvider>
                                    </Route>
                                )}
                                <Route>
                                    <MainLayout>
                                        <Suspense
                                            fallback={
                                                <Switch>
                                                    <Route exact path="/" render={() => null} />
                                                    <Route
                                                        path="/c/:conversationId"
                                                        component={ConversationDecrypting}
                                                    />
                                                    <Route component={PageLoading} />
                                                </Switch>
                                            }
                                        >
                                            <Switch>
                                                <Route exact path="/projects" component={ProjectsView} />
                                                <Route path="/projects/:projectId" component={ProjectDetailView} />
                                                {artifactsView && (
                                                    <Route exact path="/library" component={ConversationPage} />
                                                )}
                                                {imageTools && !artifactsView && (
                                                    <Route exact path="/images" component={ConversationPage} />
                                                )}
                                                {/* With artifacts view, Images and Creations are Library tabs. */}
                                                {artifactsView && imageTools && (
                                                    <Redirect
                                                        exact
                                                        from="/images"
                                                        to={{ pathname: '/library', search: '?tab=images' }}
                                                    />
                                                )}
                                                {artifactsView && <Redirect exact from="/creations" to="/library" />}
                                                {!artifactsView && imageTools && (
                                                    <Redirect exact from="/library" to="/images" />
                                                )}
                                                {apiKeyManagement && (
                                                    <Route exact path="/docs/api" component={ApiDocsPage} />
                                                )}
                                                <Route exact path="/chats" component={AllChatsView} />
                                                {schedules && isDesktopEnvironment() && (
                                                    <Route exact path="/schedules" component={SchedulesView} />
                                                )}
                                                {schedules && isDesktopEnvironment() && (
                                                    <Route
                                                        exact
                                                        path="/schedules/:scheduleId"
                                                        component={ScheduleHomeView}
                                                    />
                                                )}
                                                {showCustomize && (
                                                    <Route exact path="/customize" component={CustomizeView} />
                                                )}
                                                {showCustomize && isGuest && (
                                                    <Redirect from="/customize" to="/customize" />
                                                )}
                                                {showCustomize && !isGuest && (
                                                    <Route exact path="/customize/upload" component={UploadSkillView} />
                                                )}
                                                {showCustomize && !isGuest && (
                                                    <Route
                                                        exact
                                                        path="/customize/skills/:skillId"
                                                        component={SkillDetailView}
                                                    />
                                                )}

                                                <Route exact path="/" component={ConversationPage} />
                                                <Route path="/c/:conversationId" component={ConversationPage} />
                                            </Switch>
                                        </Suspense>
                                    </MainLayout>
                                    <DebugViewLoader />
                                </Route>
                            </Switch>
                        </CodeOnboardingProvider>
                    </DesktopAppOnboardingProvider>
                </Router>
            </DesktopOnboardingProvider>
        </PandocProvider>
    );
}
