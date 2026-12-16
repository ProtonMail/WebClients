import type { ReactNode } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { BRAND_NAME, LUMO_SHORT_APP_NAME } from '@proton/shared/lib/constants';
import lumoCat8Bit from '@proton/styles/assets/img/lumo/lumo-cat-8bit.svg';

import { isNativeMobileApp } from '../../util/userAgent';
import { ApiBaseUrlBar } from './ApiBaseUrlBar';
import { ApiDocsSectionHeader, MethodBadge, StatusTag } from './ApiDocsElements';
import type { ApiDocEndpoint } from './lumoApiDocs.config';

const StepCard = ({
    step,
    title,
    body,
    action,
    onAction,
}: {
    step: number;
    title: string;
    body: string;
    action: string;
    onAction: () => void;
}) => (
    <article className="flex flex-column flex-nowrap gap-1.5 p-4 border lumo-border radius-16 lumo-bg-panel-elevated">
        <span className="api-docs-step-number flex shrink-0 items-center justify-center mb-1 radius-12 lumo-label-small lumo-color-glyph lumo-bg-control-fill-mid">
            {step}
        </span>
        <h3 className="m-0 lumo-title-small lumo-color-glyph">{title}</h3>
        <p className="m-0 lumo-body-small lumo-color-glyph-mid">{body}</p>
        <Button size="small" shape="solid" color="weak" className="self-start mt-auto" onClick={onAction}>
            {action}
        </Button>
    </article>
);

const getBalanceStep = (showBalance: boolean, isWebPurchaseEnabled: boolean) => {
    if (!showBalance) {
        return {
            description: c('collider_2025: Info').t`Check your access and create a key before your first API request.`,
            card: {
                title: c('collider_2025: Title').t`Check organization access`,
                body: c('collider_2025: Info')
                    .t`API credits are managed by the person who pays for your organization's plan.`,
                action: c('collider_2025: Action').t`View usage`,
            },
        };
    }
    if (!isWebPurchaseEnabled) {
        return {
            description: c('collider_2025: Info').t`Check your balance and create a key before your first API request.`,
            card: {
                title: c('collider_2025: Title').t`Check your balance`,
                body: c('collider_2025: Info').t`Your balance pays for API requests.`,
                action: c('collider_2025: Action').t`View usage`,
            },
        };
    }
    return {
        description: c('collider_2025: Info').t`Add credits and create a key before your first API request.`,
        card: {
            title: c('collider_2025: Title').t`Add credits`,
            body: c('collider_2025: Info').t`Add credits so your requests keep running.`,
            action: c('collider_2025: Action').t`Manage balance`,
        },
    };
};

interface Props {
    apiBaseUrl: string;
    endpoints: ApiDocEndpoint[];
    showBalance: boolean;
    onManageBalance: () => void;
    onManageKeys: () => void;
    onNav: (id: string) => void;
    /** Shown between the use cases and the endpoints overview */
    modelsCatalog: ReactNode;
}

export const ApiDocsOverview = ({
    apiBaseUrl,
    endpoints,
    showBalance,
    onManageBalance,
    onManageKeys,
    onNav,
    modelsCatalog,
}: Props) => (
    <section id="overview" className="api-docs-page-section-anchor flex flex-column flex-nowrap gap-12">
        <div className="api-docs-hero flex flex-nowrap items-center gap-6 p-7 overflow-hidden border lumo-border radius-16 lumo-bg-panel-elevated">
            <div className="api-docs-hero__text flex flex-column flex-nowrap flex-1 items-start min-w-0">
                <h1 className="m-0 lumo-headline-small">
                    <span className="block lumo-color-glyph">{c('collider_2025: Title')
                        .t`Build intelligent apps, privately.`}</span>
                </h1>
                <p className="m-0 lumo-body-medium lumo-color-glyph-mid">
                    {c('collider_2025: Info')
                        .t`The ${LUMO_SHORT_APP_NAME} API gives you programmatic access to language models with ${BRAND_NAME}'s privacy architecture built in. No data training on your requests. No tracking.`}
                </p>
                <ApiBaseUrlBar url={apiBaseUrl} />
            </div>
            <img className="api-docs-hero__cat shrink-0" src={lumoCat8Bit} alt="" width={120} height={150} />
        </div>

        <section aria-labelledby="api-getting-started-title" className="flex flex-column flex-nowrap gap-6">
            <ApiDocsSectionHeader
                id="api-getting-started-title"
                title={c('collider_2025: Title').t`Getting started`}
                description={getBalanceStep(showBalance, !isNativeMobileApp()).description}
            />
            <div className="api-docs-card-row api-docs-card-row--steps">
                <StepCard
                    step={1}
                    {...getBalanceStep(showBalance, !isNativeMobileApp()).card}
                    onAction={onManageBalance}
                />
                <StepCard
                    step={2}
                    title={c('collider_2025: Title').t`Create an API key`}
                    body={c('collider_2025: Info').t`Create a key and store it safely. You see it only once.`}
                    action={c('collider_2025: Action').t`Manage API keys`}
                    onAction={onManageKeys}
                />
                <StepCard
                    step={3}
                    title={c('collider_2025: Title').t`Make your first request`}
                    body={c('collider_2025: Info').t`Add your key to the Authorization header and call a model.`}
                    action={c('collider_2025: Action').t`View authentication`}
                    onAction={() => onNav('authentication')}
                />
            </div>
        </section>

        {modelsCatalog}

        <section aria-labelledby="api-endpoints-overview-title" className="flex flex-column flex-nowrap gap-6">
            <ApiDocsSectionHeader
                id="api-endpoints-overview-title"
                title={c('collider_2025: Title').t`API endpoints overview`}
                description={c('collider_2025: Info').t`Every endpoint works with OpenAI client libraries.`}
            />
            <div className="api-docs-endpoint-table w-full overflow-hidden border lumo-border radius-16 lumo-bg-panel-elevated">
                <div className="api-docs-endpoint-table__head px-4 py-2.5 lumo-label-small lumo-color-glyph-mid lumo-bg-control-fill-low">
                    <span>{c('collider_2025: Label').t`Method`}</span>
                    <span>{c('collider_2025: Label').t`Path`}</span>
                    <span>{c('collider_2025: Label').t`Description`}</span>
                    <span>{c('collider_2025: Label').t`Status`}</span>
                </div>
                {endpoints.map((endpoint) => (
                    <button
                        key={endpoint.id}
                        type="button"
                        className="api-docs-endpoint-table__row w-full px-4 border-top lumo-border text-left"
                        onClick={() => onNav(endpoint.id)}
                    >
                        <span>
                            <MethodBadge method={endpoint.method} />
                        </span>
                        <code className="lumo-body-small lumo-font-mono lumo-color-glyph">{endpoint.path}</code>
                        <span className="lumo-body-small lumo-color-glyph-mid">{endpoint.description}</span>
                        <span>
                            <StatusTag status={endpoint.status} />
                        </span>
                    </button>
                ))}
            </div>
        </section>
    </section>
);
