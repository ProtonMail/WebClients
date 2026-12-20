import type { ComponentProps, ReactNode } from 'react';

import { c } from 'ttag';

import { getSwatchClassName, getSwatchStyle } from '@proton/lumo-usage/tokenSeries';
import { formatTokenCount } from '@proton/lumo-usage/usageFormat';

import { LumoIcon } from '../../components/LumoIcon/LumoIcon';

export const ApiUsageMetricCard = ({
    icon,
    label,
    value,
    hint,
}: {
    icon: ComponentProps<typeof LumoIcon>['name'];
    label: string;
    value: ReactNode;
    hint: string;
}) => (
    <div className="api-usage-metric flex flex-nowrap items-start gap-3 p-4 border radius-12">
        <div className="api-usage-metric__icon flex flex-none items-center justify-center radius-12 lumo-color-glyph-brand-text lumo-bg-control-fill">
            <LumoIcon name={icon} size={17} />
        </div>
        <div className="flex flex-column gap-1 min-w-0">
            <span className="lumo-label-small lumo-color-glyph-mid">{label}</span>
            <strong className="api-usage-metric__value lumo-title-large lumo-color-glyph">{value}</strong>
            <span className="lumo-body-small lumo-color-glyph-mid">{hint}</span>
        </div>
    </div>
);

const InputTokensFigure = ({ tokens, caption, hatched }: { tokens: number; caption: string; hatched: boolean }) => (
    <span className="flex flex-column gap-0.5">
        {formatTokenCount(tokens)}
        <span
            className={`${getSwatchClassName(hatched)} inline-flex items-center gap-1 lumo-label-small lumo-color-glyph`}
            style={getSwatchStyle('neutral')}
        >
            {caption}
        </span>
    </span>
);

export const ApiInputTokensMetricCard = ({
    uncachedInputTokens,
    cachedInputTokens,
    hint,
}: {
    uncachedInputTokens: number;
    cachedInputTokens: number;
    hint: string;
}) => (
    <ApiUsageMetricCard
        icon="ArrowDownToLine"
        label={c('collider_2025: Label').t`Input tokens`}
        value={
            <span className="api-usage-metric__figures">
                <InputTokensFigure
                    tokens={uncachedInputTokens}
                    caption={c('collider_2025: Label (input tokens)').t`uncached`}
                    hatched={false}
                />
                <InputTokensFigure
                    tokens={cachedInputTokens}
                    caption={c('collider_2025: Label (input tokens)').t`cached`}
                    hatched
                />
            </span>
        }
        hint={hint}
    />
);
