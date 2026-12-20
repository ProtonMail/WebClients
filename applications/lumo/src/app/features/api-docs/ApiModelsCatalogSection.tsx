import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { formatCredits, getApiModelPricing } from '@proton/lumo-usage/apiTokenPricing';

import { LumoIcon } from '../../components/LumoIcon/LumoIcon';
import { ApiDocsSectionHeader, ApiTag } from './ApiDocsElements';
import type { ApiModel } from './apiModels';

import './ApiModelsCatalogSection.scss';

const formatContextLength = (tokens: number) =>
    tokens % 1024 === 0 ? `${tokens / 1024}k` : new Intl.NumberFormat().format(tokens);

const modelCapabilities = (model: ApiModel) =>
    [
        model.capabilities.completionChat && {
            id: 'completion-chat',
            label: c('collider_2025: Model capability').t`chat`,
        },
        model.capabilities.functionCalling && {
            id: 'function-calling',
            label: c('collider_2025: Model capability').t`function calling`,
        },
        model.capabilities.vision && {
            id: 'vision',
            label: c('collider_2025: Model capability').t`vision`,
        },
    ].filter((capability): capability is { id: string; label: string } => Boolean(capability));

/** Models listed by the API but not offered in the docs yet. */
const HIDDEN_MODEL_ID_PREFIXES = ['apertus'];

const isListedModel = (model: ApiModel) => !HIDDEN_MODEL_ID_PREFIXES.some((prefix) => model.id.startsWith(prefix));

const PriceRow = ({ label, amount }: { label: string; amount: number | null }) => (
    <div className="flex flex-nowrap items-baseline justify-space-between gap-4">
        <dt className="lumo-body-small lumo-color-glyph-mid">{label}</dt>
        <dd className="m-0">
            {amount === null ? (
                <span className="lumo-body-small lumo-color-glyph-mid">{c('collider_2025: Label').t`Not billed`}</span>
            ) : (
                <span className="api-docs-model__price lumo-title-small lumo-color-glyph">{formatCredits(amount)}</span>
            )}
        </dd>
    </div>
);

const ModelPricing = ({ modelId }: { modelId: string }) => {
    const pricing = getApiModelPricing(modelId);
    return (
        <div className="flex flex-column flex-nowrap gap-2 mt-auto p-3 radius-12 lumo-bg-control-fill-low">
            <span className="lumo-label-small lumo-color-glyph-low">{c('collider_2025: Label')
                .t`Price per 1M tokens`}</span>
            {pricing ? (
                <dl className="flex flex-column flex-nowrap gap-1 m-0">
                    <PriceRow label={c('collider_2025: Label').t`Input`} amount={pricing.input} />
                    <PriceRow label={c('collider_2025: Label').t`Output`} amount={pricing.output} />
                    <PriceRow label={c('collider_2025: Label').t`Cached input`} amount={pricing.cacheInput} />
                </dl>
            ) : (
                <p className="m-0 lumo-body-small lumo-color-glyph-mid">{c('collider_2025: Info').t`Not listed yet`}</p>
            )}
        </div>
    );
};

const ModelsList = ({ models }: { models: ApiModel[] }) => (
    <ul className="api-docs-models unstyled w-full m-0">
        {models.map((model) => {
            const contextLength = formatContextLength(model.maxContextLength);
            return (
                <li
                    key={model.id}
                    className="flex flex-column flex-nowrap gap-4 p-4 border lumo-border radius-16 lumo-bg-panel-elevated"
                >
                    <div className="flex flex-nowrap items-start justify-space-between gap-3">
                        <div className="flex flex-column flex-nowrap gap-0.5 min-w-0">
                            <h3 className="m-0 lumo-title-medium lumo-color-glyph">{model.name}</h3>
                            <code className="lumo-body-small lumo-font-mono lumo-color-glyph-mid">{model.id}</code>
                        </div>
                        <ApiTag tone="info">{c('collider_2025: Label').t`${contextLength} context`}</ApiTag>
                    </div>
                    <p className="m-0 lumo-body-medium lumo-color-glyph-mid">{model.description}</p>
                    <span className="flex flex-wrap gap-1">
                        {modelCapabilities(model).map((capability) => (
                            <ApiTag key={capability.id}>{capability.label}</ApiTag>
                        ))}
                    </span>
                    <ModelPricing modelId={model.id} />
                </li>
            );
        })}
    </ul>
);

const ModelsErrorState = ({ onRetry }: { onRetry: () => void }) => (
    <div className="api-docs-models-error flex flex-column flex-nowrap items-center gap-3 text-center">
        <span className="api-docs-models-error__icon flex items-center justify-center radius-16 lumo-color-glyph lumo-bg-control-fill-mid">
            <LumoIcon name="CircleExclamationPoint" size={24} strokeWidth={1.4} aria-hidden />
        </span>
        <h3 className="m-0 lumo-title-medium lumo-color-glyph">{c('collider_2025: Title').t`Models could not load`}</h3>
        <p className="m-0 lumo-body-medium lumo-color-glyph-mid">
            {c('collider_2025: Info').t`Check your connection and try again. The rest of the docs still works.`}
        </p>
        <Button shape="solid" color="weak" onClick={onRetry}>
            {c('collider_2025: Action').t`Retry`}
        </Button>
    </div>
);

export type ApiModelsCatalogStatus = 'loading' | 'success' | 'error';

export const ApiModelsCatalogSection = ({
    status,
    models,
    onRetry,
}: {
    status: ApiModelsCatalogStatus;
    models: ApiModel[];
    onRetry: () => void;
}) => {
    const listedModels = models.filter(isListedModel);
    return (
        <section id="models" className="api-docs-page-section-anchor flex flex-column flex-nowrap gap-6">
            <ApiDocsSectionHeader
                title={c('collider_2025: Title').t`Models & pricing`}
                description={
                    status === 'error'
                        ? c('collider_2025: Info').t`Pass a model ID in your request. Prices in credits per 1M tokens.`
                        : c('collider_2025: Info')
                              .t`Pass a model ID in your request. You pay only for the tokens you use.`
                }
            />

            {status === 'error' ? <ModelsErrorState onRetry={onRetry} /> : null}

            {status === 'loading' && listedModels.length === 0 ? (
                <p className="m-0 lumo-body-medium lumo-color-glyph-mid">{c('collider_2025: Info')
                    .t`Loading available models…`}</p>
            ) : null}

            {status === 'success' && listedModels.length === 0 ? (
                <p className="m-0 lumo-body-medium lumo-color-glyph-mid">{c('collider_2025: Info')
                    .t`No API models are currently available.`}</p>
            ) : null}

            {status !== 'error' && listedModels.length > 0 ? <ModelsList models={listedModels} /> : null}
        </section>
    );
};
