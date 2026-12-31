import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useHistory, useLocation } from 'react-router-dom';

import { clsx } from 'clsx';
import { c } from 'ttag';

import { useEntitlementChecksForOrgAndUser } from '@proton/account/entitlementCatalog/hooks';
import { useMember } from '@proton/account/member/hook';
import { useApi } from '@proton/app-context/useApi';
import { Tabs } from '@proton/atoms/Tabs/Tabs';
import ErrorBoundary from '@proton/components/containers/app/ErrorBoundary';
import GenericError from '@proton/components/containers/error/GenericError';
import { canSeeBalance } from '@proton/lumo-usage/apiKeysHelpers';
import { LUMO_SHORT_APP_NAME } from '@proton/shared/lib/constants';
import type { Member } from '@proton/shared/lib/interfaces/Member';

import { useNativeComposerVisibilityApi } from '../../components/Composer/hooks/useNativeComposerVisibilityApi';
import { SignInButton } from '../../components/Guest/SignInLink';
import { useIsLumoSmallScreen } from '../../hooks/useIsLumoSmallScreen';
import { useLumoFlags } from '../../hooks/useLumoFlags';
import { useLumoPlan } from '../../hooks/useLumoPlan';
import { LumoLayoutWithDrawer } from '../../layouts/LumoLayout';
import { useIsGuest } from '../../providers/IsGuestProvider';
import {
    useDebugApiAccessDenied,
    useDebugApiOrganizationMemberView,
    useDebugApiOrganizationView,
} from '../../services/apiUsageDebugStore';
import ApiKeysPanel from '../api-keys/ApiKeysPanel';
import { ApiUsagePanel } from '../api-keys/ApiUsagePanel';
import { ApiUpgradeCard } from '../plan/components/ApiUpgradeCard';
import { ApiDocsCodeBlock } from './ApiDocsCodeBlock';
import { ApiDocsNotice, ApiDocsParamTable, ApiDocsSectionHeader, MethodBadge } from './ApiDocsElements';
import { ApiDocsEndpointsSection, getEndpointGroupTitle } from './ApiDocsEndpointsSection';
import { ApiDocsLumoCodeSection } from './ApiDocsLumoCodeSection';
import { ApiDocsOverview } from './ApiDocsOverview';
import { ApiModelsCatalogSection } from './ApiModelsCatalogSection';
import { markApiDocsVisited } from './apiDocsVisit';
import { type ApiModel, parseApiModelsResponse } from './apiModels';
import {
    type ApiDocEndpointGroup,
    type ChatExampleVariant,
    type CodeLang,
    LUMO_API_DOCS_SPEC,
} from './lumoApiDocs.config';
import { WorkflowCodegenPanel } from './workflow-builder';

import './ApiDocsPage.scss';

/** Docs anchors in page order, which the nav follows while scrolling. */
const getDocsSectionIds = (endpointGroups: ApiDocEndpointGroup[]) => [
    'overview',
    'models',
    'authentication',
    ...endpointGroups.flatMap((group) => group.endpoints.map(({ id }) => id)),
    'code',
];

const SHOW_WORKFLOW_BUILDER = false;

/** A section counts as in view once its top passes this far below the top of the scroll area. */
const SECTION_IN_VIEW_OFFSET = 32;

const scrollToAnchor = (id: string) => {
    const el = document.getElementById(id);
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
};

interface ApiDocsNavProps {
    activeId: string;
    endpointGroups: ApiDocEndpointGroup[];
    onNav: (id: string) => void;
}

const ApiDocsNav = ({ activeId, endpointGroups, onNav }: ApiDocsNavProps) => {
    const sectionLabels: Record<string, string> = {
        overview: c('collider_2025: Nav').t`Overview`,
        authentication: c('collider_2025: Nav').t`Authentication`,
        models: c('collider_2025: Nav').t`Models & pricing`,
        code: c('collider_2025: Nav').t`${LUMO_SHORT_APP_NAME} Code`,
    };

    const renderSectionLink = (id: string) => (
        <button
            key={id}
            type="button"
            className={clsx(
                'api-docs-nav__item flex items-center w-full px-2.5 radius-8 text-left',
                activeId === id
                    ? 'is-active lumo-label-large lumo-color-glyph'
                    : 'lumo-body-medium lumo-color-glyph-mid'
            )}
            aria-current={activeId === id ? 'location' : undefined}
            onClick={() => onNav(id)}
        >
            {sectionLabels[id]}
        </button>
    );

    return (
        <nav className="api-docs-nav gap-0.5" aria-label={c('collider_2025: Title').t`API documentation`}>
            {renderSectionLink('overview')}
            {renderSectionLink('models')}
            {renderSectionLink('authentication')}
            <div className="api-docs-nav__label api-docs-nav__label--section pb-1 pl-2.5 lumo-label-small lumo-color-glyph-low">
                {c('collider_2025: Nav').t`Endpoints`}
            </div>
            {endpointGroups.map((group) => (
                <div key={group.id} className="flex flex-column flex-nowrap gap-0.5">
                    <div className="api-docs-nav__label pt-2 pb-1 pl-2.5 lumo-label-small lumo-color-glyph-low">
                        {getEndpointGroupTitle(group.id)}
                    </div>
                    {group.endpoints.map((endpoint) => (
                        <button
                            key={endpoint.id}
                            type="button"
                            className={clsx(
                                'api-docs-nav__item flex flex-nowrap items-center gap-1.5 w-full px-2.5 radius-8 text-left',
                                activeId === endpoint.id && 'is-active'
                            )}
                            aria-current={activeId === endpoint.id ? 'location' : undefined}
                            onClick={() => onNav(endpoint.id)}
                        >
                            <MethodBadge method={endpoint.method} />
                            <span
                                className={clsx(
                                    'min-w-0 lumo-body-small lumo-font-mono text-ellipsis',
                                    activeId === endpoint.id ? 'lumo-color-glyph' : 'lumo-color-glyph-mid'
                                )}
                            >
                                {endpoint.path}
                            </span>
                        </button>
                    ))}
                </div>
            ))}
            <div className="api-docs-nav__label api-docs-nav__label--section pb-1 pl-2.5 lumo-label-small lumo-color-glyph-low">
                {c('collider_2025: Nav').t`Built on the API`}
            </div>
            {renderSectionLink('code')}
        </nav>
    );
};

type DocsTab = 'api' | 'usage' | 'keys' | 'workflow';
type ApiModelsState =
    | { status: 'loading'; models: ApiModel[] }
    | { status: 'success'; models: ApiModel[] }
    | { status: 'error'; models: ApiModel[] };

const ApiAccessDeniedNotice = () => (
    <div className="flex flex-column flex-nowrap items-start gap-2 p-6 border radius-12 lumo-bg-control-fill">
        <strong>{c('collider_2025: Title').t`API access is not enabled`}</strong>
        <p className="m-0 lumo-color-glyph-mid">
            {c('collider_2025: Info')
                .t`Your organization has not allowed API access for your account. Contact your organization administrator to request access.`}
        </p>
    </div>
);

const ApiNotIncludedNotice = () => (
    <div className="p-6 border radius-12 lumo-bg-control-fill">
        <p className="m-0 lumo-color-glyph-mid">{c('collider_2025: Info').t`Your plan doesn't include API access.`}</p>
    </div>
);

const AskForSeatNotice = () => (
    <div className="p-6 border radius-12 lumo-bg-control-fill">
        <p className="m-0 lumo-color-glyph-mid">
            {c('collider_2025: Info')
                .t`Ask your organization administrator to assign a ${LUMO_SHORT_APP_NAME} seat to your account to use the API.`}
        </p>
    </div>
);

interface ApiDocsPageContentProps {
    hasLumoApi: boolean;
    isEntitlementsLoading: boolean;
    member?: Member;
}

const ApiDocsPageContent = ({ hasLumoApi, isEntitlementsLoading, member }: ApiDocsPageContentProps) => {
    const history = useHistory();
    const location = useLocation();
    const { isSmallScreen } = useIsLumoSmallScreen();
    const { apiKeyManagement } = useLumoFlags();
    const isGuest = useIsGuest();
    const { hasLumoPlus, isLumoPlanLoading, canShowTalkToAdminLumoUpsell, isOrgAdmin, userIsMember } = useLumoPlan();
    const debugOrganizationView = useDebugApiOrganizationView();
    const debugOrganizationMemberView = useDebugApiOrganizationMemberView();
    const isAccessLoading = isLumoPlanLoading || isEntitlementsLoading;
    const spec = LUMO_API_DOCS_SPEC;

    const effectiveOrgAdmin = isOrgAdmin || debugOrganizationView;
    const isOrgMember = debugOrganizationMemberView || (!effectiveOrgAdmin && userIsMember);
    const debugApiAccessDenied = useDebugApiAccessDenied();
    const apiAccessDenied = isOrgMember && debugApiAccessDenied;
    const hasApiAccess = hasLumoApi && (hasLumoPlus || isOrgAdmin);
    // ApiUpgradeCard decides whether the plan with API access is on sale.
    const canOfferApiUpgrade = apiKeyManagement && !isGuest && !isOrgMember && !effectiveOrgAdmin;
    const apiNotIncluded = canOfferApiUpgrade ? (
        <ApiUpgradeCard fallback={<ApiNotIncludedNotice />} />
    ) : (
        <ApiNotIncludedNotice />
    );
    const canManageApiKeys =
        !isGuest && apiKeyManagement && (hasApiAccess || (hasLumoApi && isOrgMember)) && !apiAccessDenied;
    /** Organization preview only reveals mocked UI and does not grant backend permissions. */
    const canViewApiUsage =
        !apiAccessDenied &&
        !isGuest &&
        apiKeyManagement &&
        (hasApiAccess || debugOrganizationView || debugOrganizationMemberView);
    /** The Overview tab offers the plan with API access instead of usage; the card replaces the page heading. */
    const mayShowApiUpgradeCard =
        canOfferApiUpgrade && !isAccessLoading && !apiAccessDenied && !canViewApiUsage && !hasLumoApi;
    const overviewHeading = (
        <>
            <h1 className="mt-0 mb-1 lumo-headline-small">{c('collider_2025: Title').t`API overview`}</h1>
            <p className="m-0 mb-6 lumo-body-medium lumo-color-glyph-mid">
                {isOrgMember
                    ? c('collider_2025: Info').t`Monitor your API usage.`
                    : c('collider_2025: Info').t`Monitor your balance, usage, spending controls, and access.`}
            </p>
        </>
    );

    const hash = location.hash.replace(/^#/, '');
    const docsTab: DocsTab =
        hash === 'api-usage'
            ? 'usage'
            : hash === 'api-keys'
              ? 'keys'
              : hash === 'workflow' && SHOW_WORKFLOW_BUILDER
                ? 'workflow'
                : 'api';
    const [activeNav, setActiveNav] = useState('overview');
    const [chatExample, setChatExample] = useState<ChatExampleVariant>('basic');
    const [codeLang, setCodeLang] = useState<CodeLang>('curl');
    const bodyRef = useRef<HTMLDivElement>(null);
    const api = useApi();
    const [apiModelsState, setApiModelsState] = useState<ApiModelsState>({ status: 'loading', models: [] });
    const [apiModelsReload, setApiModelsReload] = useState(0);

    useEffect(() => {
        const abortController = new AbortController();
        setApiModelsState((current) => ({ status: 'loading', models: current.models }));

        void api<unknown>({
            url: 'lumo/v1/docs/models',
            method: 'get',
            params: { tier: 'paid' },
            signal: abortController.signal,
            silence: true,
        })
            .then(parseApiModelsResponse)
            .then((models) => setApiModelsState({ status: 'success', models }))
            .catch((error: unknown) => {
                if (error instanceof DOMException && error.name === 'AbortError') {
                    return;
                }
                setApiModelsState((current) => ({ status: 'error', models: current.models }));
            });

        return () => abortController.abort();
    }, [api, apiModelsReload]);

    const flatEndpoints = useMemo(() => spec.endpointGroups.flatMap((g) => g.endpoints), [spec.endpointGroups]);

    const handleNav = useCallback((id: string) => {
        setActiveNav(id);
        scrollToAnchor(id);
    }, []);

    const selectDocsTab = useCallback(
        (tab: DocsTab) => {
            if (tab === 'usage') {
                history.replace({ pathname: location.pathname, search: location.search, hash: '#api-usage' });
            } else if (tab === 'keys') {
                history.replace({ pathname: location.pathname, search: location.search, hash: '#api-keys' });
            } else if (tab === 'workflow') {
                history.replace({ pathname: location.pathname, search: location.search, hash: '#workflow' });
            } else {
                history.replace({ pathname: location.pathname, search: location.search, hash: '' });
            }
        },
        [history, location.pathname, location.search]
    );

    useEffect(() => {
        if (docsTab !== 'api') {
            return;
        }
        markApiDocsVisited();
        if (hash) {
            setActiveNav(hash);
            const frame = requestAnimationFrame(() => scrollToAnchor(hash));
            return () => cancelAnimationFrame(frame);
        }
    }, [docsTab, hash]);

    useEffect(() => {
        const body = bodyRef.current;
        if (docsTab !== 'api' || !body) {
            return;
        }
        const ids = getDocsSectionIds(spec.endpointGroups);
        let frame = 0;

        const updateActiveNav = () => {
            frame = 0;
            if (body.scrollTop + body.clientHeight >= body.scrollHeight - 1) {
                setActiveNav(ids[ids.length - 1]);
                return;
            }
            const threshold = body.getBoundingClientRect().top + SECTION_IN_VIEW_OFFSET;
            const inView = ids.filter((id) => {
                const top = document.getElementById(id)?.getBoundingClientRect().top;
                return top !== undefined && top <= threshold;
            });
            setActiveNav(inView[inView.length - 1] ?? ids[0]);
        };
        const handleScroll = () => {
            frame ||= requestAnimationFrame(updateActiveNav);
        };

        body.addEventListener('scroll', handleScroll, { passive: true });
        return () => {
            body.removeEventListener('scroll', handleScroll);
            cancelAnimationFrame(frame);
        };
    }, [docsTab, spec.endpointGroups]);

    useNativeComposerVisibilityApi({ hideComposer: true });

    const apiKeysLink = (
        <button
            key="api-keys-link"
            type="button"
            className="link align-baseline p-0"
            onClick={() => selectDocsTab('keys')}
        >
            {c('collider_2025: Link').t`API keys`}
        </button>
    );

    const docsTabs: { value: DocsTab; title: string }[] = [
        { value: 'usage', title: c('collider_2025: Tab').t`Overview` },
        { value: 'api', title: c('collider_2025: Tab').t`Docs` },
        { value: 'keys', title: c('collider_2025: Tab').t`API keys` },
        ...(SHOW_WORKFLOW_BUILDER
            ? [{ value: 'workflow' as const, title: c('collider_2025: Tab').t`Workflow Builder` }]
            : []),
    ];

    const docsTabsHeader = (
        <div className="flex flex-row justify-center w-full">
            <Tabs
                variant="modern"
                contained
                className="api-docs-page-tabs lumo-layout-header-control max-w-full"
                value={docsTabs.findIndex(({ value }) => value === docsTab)}
                onChange={(index) => selectDocsTab(docsTabs[index].value)}
                tabs={docsTabs}
            />
        </div>
    );

    return (
        <LumoLayoutWithDrawer drawer={{ disabled: true }} header={{ component: isSmallScreen ? null : docsTabsHeader }}>
            <div className="api-docs-page flex flex-column flex-nowrap flex-1 w-full min-h-0 px-8 pt-2">
                <div
                    ref={bodyRef}
                    className="api-docs-page-body flex flex-column flex-nowrap flex-1 items-center w-full max-w-custom min-h-0 mx-auto overflow-y-auto"
                    style={{ '--max-w-custom': docsTab === 'api' ? '75rem' : '60rem' }}
                >
                    {isSmallScreen && <div className="shrink-0 w-full mb-4 overflow-x-auto">{docsTabsHeader}</div>}
                    {docsTab === 'api' && (
                        <div className="api-docs-page-body-panel w-full min-w-0">
                            <div className="api-docs-page-layout">
                                <ApiDocsNav
                                    activeId={activeNav}
                                    endpointGroups={spec.endpointGroups}
                                    onNav={handleNav}
                                />

                                <main className="api-docs-page-main flex flex-column flex-nowrap gap-12 w-full min-w-0 pb-8">
                                    <ApiDocsOverview
                                        apiBaseUrl={spec.apiBaseUrl}
                                        endpoints={flatEndpoints}
                                        showBalance={canSeeBalance(isOrgMember, member)}
                                        onManageBalance={() => selectDocsTab('usage')}
                                        onManageKeys={() => selectDocsTab('keys')}
                                        onNav={handleNav}
                                        modelsCatalog={
                                            <ApiModelsCatalogSection
                                                status={apiModelsState.status}
                                                models={apiModelsState.models}
                                                onRetry={() => setApiModelsReload((value) => value + 1)}
                                            />
                                        }
                                    />

                                    <section
                                        id="authentication"
                                        className="api-docs-page-section-anchor flex flex-column flex-nowrap gap-6"
                                    >
                                        <ApiDocsSectionHeader
                                            title={c('collider_2025: Title').t`Authentication`}
                                            description={
                                                isGuest
                                                    ? c('collider_2025: Info')
                                                          .t`Every request needs your API key in the Authorization header. Keys belong to your account. Manage keys after you sign in.`
                                                    : c('collider_2025: Info')
                                                          .jt`Every request needs your API key in the Authorization header. Keys belong to your account. Delete them in ${apiKeysLink}.`
                                            }
                                        />
                                        <ApiDocsParamTable
                                            title={c('collider_2025: Title').t`Required headers`}
                                            rows={[
                                                {
                                                    name: 'Authorization',
                                                    type: 'string',
                                                    required: true,
                                                    description: c('collider_2025: Info')
                                                        .t`Authenticates the request. Never put it in client-side code.`,
                                                },
                                                {
                                                    name: 'Content-Type',
                                                    type: 'application/json',
                                                    required: true,
                                                    description: c('collider_2025: Info')
                                                        .t`Required on all POST requests with a JSON body.`,
                                                },
                                            ]}
                                        />
                                        <ApiDocsCodeBlock
                                            codeByLang={spec.authExamples}
                                            lang={codeLang}
                                            onLangChange={setCodeLang}
                                        />
                                        <ApiDocsNotice>
                                            {c('collider_2025: Info')
                                                .t`Security note: never put API keys in client-side code. Use environment variables and a server-side proxy in production.`}
                                        </ApiDocsNotice>
                                    </section>

                                    <ApiDocsEndpointsSection
                                        groups={spec.endpointGroups}
                                        chatExamples={spec.chatExamples}
                                        chatExample={chatExample}
                                        onChatExampleChange={setChatExample}
                                        codeLang={codeLang}
                                        onCodeLangChange={setCodeLang}
                                        serverTools={spec.serverTools}
                                        imageMessageExample={spec.imageMessageExample}
                                    />

                                    <ApiDocsLumoCodeSection />
                                </main>
                            </div>
                        </div>
                    )}

                    {docsTab === 'usage' && (
                        <div className="api-docs-page-body-panel api-docs-page-body-panel--fill w-full min-w-0">
                            {!canViewApiUsage && !mayShowApiUpgradeCard && overviewHeading}
                            {isGuest ? (
                                <div className="flex flex-column flex-nowrap items-start gap-4 p-6 border radius-12 lumo-bg-control-fill">
                                    <p className="m-0 lumo-color-glyph-mid">
                                        {c('collider_2025: Info')
                                            .t`Sign in to view API usage and balance for ${LUMO_SHORT_APP_NAME}.`}
                                    </p>
                                    <SignInButton color="norm" shape="solid" />
                                </div>
                            ) : isAccessLoading ? (
                                <p className="m-0 lumo-color-glyph-mid">{c('collider_2025: Info').t`Loading…`}</p>
                            ) : apiAccessDenied ? (
                                <ApiAccessDeniedNotice />
                            ) : canViewApiUsage ? (
                                <ApiUsagePanel />
                            ) : mayShowApiUpgradeCard ? (
                                // The upgrade card stands alone; the heading comes back with the plain notice.
                                <ApiUpgradeCard
                                    fallback={
                                        <>
                                            {overviewHeading}
                                            <ApiNotIncludedNotice />
                                        </>
                                    }
                                />
                            ) : !hasLumoApi ? (
                                apiNotIncluded
                            ) : canShowTalkToAdminLumoUpsell && !hasLumoPlus ? (
                                <AskForSeatNotice />
                            ) : (
                                <div className="p-6 border radius-12 lumo-bg-control-fill">
                                    <p className="m-0 lumo-color-glyph-mid">
                                        {c('collider_2025: Info')
                                            .t`API usage is not available for your account at the moment.`}
                                    </p>
                                </div>
                            )}
                        </div>
                    )}

                    {docsTab === 'keys' && (
                        <div className="api-docs-page-body-panel api-docs-page-body-panel--fill w-full min-w-0">
                            {isGuest ? (
                                <div className="flex flex-column flex-nowrap items-start gap-4 p-6 border radius-12 lumo-bg-control-fill">
                                    <p className="m-0 lumo-color-glyph-mid">
                                        {c('collider_2025: Info')
                                            .t`Sign in to create and manage API keys for ${LUMO_SHORT_APP_NAME}.`}
                                    </p>
                                    <SignInButton color="norm" shape="solid" />
                                </div>
                            ) : isAccessLoading ? (
                                <p className="m-0 lumo-color-glyph-mid">{c('collider_2025: Info').t`Loading…`}</p>
                            ) : apiAccessDenied ? (
                                <ApiAccessDeniedNotice />
                            ) : canManageApiKeys ? (
                                <ApiKeysPanel />
                            ) : !hasLumoApi ? (
                                apiNotIncluded
                            ) : canShowTalkToAdminLumoUpsell && !hasLumoPlus ? (
                                <AskForSeatNotice />
                            ) : (
                                <div className="p-6 border radius-12 lumo-bg-control-fill">
                                    <p className="m-0 lumo-color-glyph-mid">
                                        {c('collider_2025: Info')
                                            .t`API key management is not available for your account at the moment.`}
                                    </p>
                                </div>
                            )}
                        </div>
                    )}

                    {docsTab === 'workflow' && (
                        <div className="api-docs-page-body-panel w-full min-w-0">
                            <WorkflowCodegenPanel isGuest={isGuest} />
                        </div>
                    )}
                </div>
            </div>
        </LumoLayoutWithDrawer>
    );
};

const SignedInApiDocsPage = () => {
    const [entitlements, isEntitlementsLoading] = useEntitlementChecksForOrgAndUser();
    const [member] = useMember();
    return (
        <ApiDocsPageContent
            hasLumoApi={entitlements.hasLumoApi}
            isEntitlementsLoading={isEntitlementsLoading}
            member={member}
        />
    );
};

export const ApiDocsPage = () =>
    useIsGuest() ? (
        <ApiDocsPageContent hasLumoApi={false} isEntitlementsLoading={false} />
    ) : (
        <ErrorBoundary
            component={
                <LumoLayoutWithDrawer drawer={{ disabled: true }}>
                    <GenericError />
                </LumoLayoutWithDrawer>
            }
        >
            <SignedInApiDocsPage />
        </ErrorBoundary>
    );
