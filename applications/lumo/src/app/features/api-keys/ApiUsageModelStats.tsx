import { c } from 'ttag';

import { formatCredits, getApiModelPricing } from '../api-docs/apiTokenPricing';
import { formatTokenCount } from './apiKeysHelpers';
import { type ApiModelUsage, getCostLabel } from './apiUsage';

const RateHint = ({ amount }: { amount: number | null | undefined }) => {
    if (amount == null) {
        return null;
    }

    const formattedAmount = formatCredits(amount);
    return (
        <small className="api-usage-model__rate lumo-label-small lumo-color-glyph-mid">{c('collider_2025: Label')
            .t`${formattedAmount} per 1M tokens`}</small>
    );
};

const TokenFigure = ({ label, tokens, rate }: { label: string; tokens: number; rate: number | null | undefined }) => (
    <div className="flex flex-column gap-0.5">
        <span>{label}</span>
        <strong>{formatTokenCount(tokens)}</strong>
        <RateHint amount={rate} />
    </div>
);

/** Per-model usage stats with the matching price in credits shown under each figure. */
export const ApiUsageModelStats = ({ usage }: { usage: ApiModelUsage }) => {
    const rates = getApiModelPricing(usage.model);

    return (
        <div
            // eslint-disable-next-line jsx-a11y/prefer-tag-over-role
            role="group"
            aria-label={usage.model}
            className="api-usage-model min-w-0 m-0 border radius-12 lumo-bg-control-fill"
        >
            <span
                className={`api-usage-model__name px-2 api-usage-model__name--${usage.model} inline-flex lumo-label-small`}
            >
                {usage.model}
            </span>
            <div className="api-usage-model__stats gap-2 mt-3">
                <TokenFigure
                    label={c('collider_2025: Label').t`Input`}
                    tokens={usage.uncachedInputTokens}
                    rate={rates?.input}
                />
                <TokenFigure
                    label={c('collider_2025: Label').t`Cached input`}
                    tokens={usage.cachedInputTokens}
                    rate={rates?.cacheInput}
                />
                <TokenFigure
                    label={c('collider_2025: Label').t`Output`}
                    tokens={usage.outputTokens}
                    rate={rates?.output}
                />
                <div className="flex flex-column gap-0.5">
                    <span>{c('collider_2025: Label').t`Balance used`}</span>
                    <strong>{getCostLabel(usage.cost)}</strong>
                </div>
            </div>
        </div>
    );
};
