import { clsx } from 'clsx';
import { c } from 'ttag';

import { type ApiModelUsage, getCostLabel } from '@proton/lumo-usage/apiUsage';
import { formatTokenCount } from '@proton/lumo-usage/usageFormat';

const UsageFigure = ({ label, value }: { label: string; value: string }) => (
    <div className="flex flex-column gap-0.5">
        <span className="text-break text-hyphens">{label}</span>
        <strong>{value}</strong>
    </div>
);

export const ApiUsageModelStats = ({ usage }: { usage: ApiModelUsage }) => (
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
            <UsageFigure
                label={c('collider_2025: Label').t`Uncached input`}
                value={formatTokenCount(usage.uncachedInputTokens)}
            />
            <UsageFigure
                label={c('collider_2025: Label').t`Cached input`}
                value={formatTokenCount(usage.cachedInputTokens)}
            />
            <UsageFigure label={c('collider_2025: Label').t`Output`} value={formatTokenCount(usage.outputTokens)} />
            <UsageFigure label={c('collider_2025: Label').t`Balance used`} value={getCostLabel(usage.cost)} />
        </div>
    </div>
);

export const ApiUsageModelStatsGrid = ({ models, className }: { models: ApiModelUsage[]; className?: string }) => (
    <div className={clsx('api-usage-models-grid gap-2.5', className)}>
        {models.map((usage) => (
            <ApiUsageModelStats key={usage.model} usage={usage} />
        ))}
    </div>
);
