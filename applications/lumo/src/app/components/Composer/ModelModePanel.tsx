import { clsx } from 'clsx';
import { c } from 'ttag';

import { LUMO_SHORT_APP_NAME, LUMO_UPSELL_PATHS } from '@proton/shared/lib/constants';
import { useFlag } from '@proton/unleash/useFlag';

import type { ModelTier, ResponseMode } from '../../providers/ModelTierProvider';
import { isLimitExhausted, isModelTierSelectable } from '../../services/usageLimitsStore';
import type { LumoRemainingLimits } from '../../types-api';
import BasicUpgradeButton from '../../upsells/primitives/BasicUpgradeButton';
import { getModelDisplayName } from '../../util/modelTierDisplay';
import { sendUpgradeButtonClickedEvent } from '../../util/telemetry';
import { LumoIcon } from '../LumoIcon/LumoIcon';

type ModelModePanelLayout = 'dropdown' | 'sheet';

export interface ModelModeOption {
    tier: ModelTier;
    getLabel: () => string;
    getShortLabel: () => string;
    getDescription: () => string;
    /** Uses left in the model's pool; `null` when it has no limit. */
    getRemaining?: () => number | null | undefined;
    getUnavailableReason?: () => 'high-load' | null;
    isDisabled?: () => boolean;
}

export interface ResponseModeOption {
    mode: ResponseMode;
    getLabel: () => string;
    getDescription: () => string;
}

export const getResponseModeOptions = (): ResponseModeOption[] => [
    {
        mode: 'fast',
        getLabel: () => c('collider_2025: Label').t`Fast mode`,
        getDescription: () => c('collider_2025: Description').t`Quick answers, less waiting`,
    },
    {
        mode: 'thinking',
        getLabel: () => c('collider_2025: Label').t`Thinking mode`,
        getDescription: () => c('collider_2025: Description').t`More thorough answers, but can take longer`,
    },
];

type ModelStatusBadgeVariant = 'exhausted' | 'high-load';

const getModelStatusBadge = (
    remaining: number | null | undefined,
    unavailableReason: 'high-load' | null
): { label: string; variant: ModelStatusBadgeVariant } | null => {
    if (unavailableReason === 'high-load') {
        return {
            label: c('collider_2025: Info').t`High load`,
            variant: 'high-load',
        };
    }

    if (remaining !== undefined && isLimitExhausted(remaining)) {
        return {
            label: c('collider_2025: Info').t`Ran out`,
            variant: 'exhausted',
        };
    }

    // if (shouldShowRemainingLimitIndicator(remaining) && remaining !== undefined && isLimitLow(remaining)) {
    //     return {
    //         label: c('collider_2025: Info').ngettext(msgid`${remaining} left`, `${remaining} left`, remaining),
    //         variant: 'low',
    //     };
    // }

    return null;
};

const SelectionOptionRow = ({
    label,
    description,
    isSelected,
    isDisabled = false,
    onSelect,
    statusBadge = null,
}: {
    label: string;
    description: string;
    isSelected: boolean;
    isDisabled?: boolean;
    onSelect: () => void;
    statusBadge?: { label: string; variant: ModelStatusBadgeVariant } | null;
}) => {
    return (
        <button
            type="button"
            className={clsx(
                'model-mode-option flex flex-row flex-nowrap items-center gap-3 w-full px-2 py-2 border-none radius-12 text-left lumo-color-glyph cursor-pointer',
                isSelected && 'is-selected',
                isDisabled && 'is-disabled cursor-not-allowed'
            )}
            disabled={isDisabled}
            onClick={isDisabled ? undefined : onSelect}
        >
            <div className="model-mode-option-radio shrink-0">
                {isSelected ? (
                    <LumoIcon name="CircleCheck" size={20} className="lumo-color-glyph" />
                ) : (
                    <LumoIcon
                        name="Circle"
                        size={20}
                        className={isDisabled ? 'lumo-color-glyph-disabled' : 'lumo-color-glyph-mid'}
                    />
                )}
            </div>
            <div className="flex flex-column flex-nowrap flex-1 gap-0.5 min-w-0">
                <div className="flex flex-row flex-nowrap items-center gap-2 min-w-0">
                    <span className={clsx('lumo-label-small', isDisabled && 'lumo-color-glyph-mid')}>{label}</span>
                    {statusBadge && (
                        <span
                            className={clsx(
                                'model-mode-status-pill py-0.5 px-2 shrink-0 lumo-label-small',
                                `model-mode-status-pill--${statusBadge.variant}`
                            )}
                        >
                            {statusBadge.label}
                        </span>
                    )}
                </div>
                <span className={clsx('lumo-body-small', isSelected ? 'lumo-color-glyph' : 'lumo-color-glyph-mid')}>
                    {description}
                </span>
            </div>
        </button>
    );
};

const ModelOptionRow = ({
    option,
    isSelected,
    isDisabled,
    onSelect,
}: {
    option: ModelModeOption;
    isSelected: boolean;
    isDisabled: boolean;
    onSelect: () => void;
}) => {
    const remaining = option.getRemaining?.();
    const unavailableReason = option.getUnavailableReason?.() ?? null;
    const statusBadge = getModelStatusBadge(remaining, unavailableReason);

    return (
        <SelectionOptionRow
            label={option.getLabel()}
            description={option.getDescription()}
            isSelected={isSelected}
            isDisabled={isDisabled}
            onSelect={onSelect}
            statusBadge={statusBadge}
        />
    );
};

const ResponseModeOptionRow = ({
    option,
    isSelected,
    onSelect,
}: {
    option: ResponseModeOption;
    isSelected: boolean;
    onSelect: () => void;
}) => {
    return (
        <SelectionOptionRow
            label={option.getLabel()}
            description={option.getDescription()}
            isSelected={isSelected}
            onSelect={onSelect}
        />
    );
};

const ResponseModeRow = ({
    option,
    isActive,
    onSelect,
}: {
    option: ResponseModeOption;
    isActive: boolean;
    onSelect: () => void;
}) => (
    <button
        type="button"
        role="tab"
        aria-selected={isActive}
        className={clsx(
            'model-mode-tab flex flex-column flex-nowrap gap-0.5 w-full p-3 border-none radius-12 text-left lumo-color-glyph cursor-pointer',
            isActive && 'is-active'
        )}
        onClick={onSelect}
    >
        <span className="lumo-label-small">{option.getLabel()}</span>
        <span className={clsx('lumo-body-small', isActive ? 'lumo-color-glyph' : 'lumo-color-glyph-mid')}>
            {option.getDescription()}
        </span>
    </button>
);

export interface ModelModePanelProps {
    layout: ModelModePanelLayout;
    modelOptions: ModelModeOption[];
    responseModeOptions: ResponseModeOption[];
    selectedModelTier: ModelTier;
    responseMode: ResponseMode;
    showUpgradeFooter: boolean;
    /** For a paid user, the higher plan the footer offers; the footer then names it instead of the general pitch. */
    upgradePlanName?: string;
    upsellPath?: string;
    onUpgrade?: () => void;
    onSelectModel: (tier: ModelTier) => void;
    onSelectResponseMode: (mode: ResponseMode) => void;
    onClose?: () => void;
}

export const ModelModePanel = ({
    layout,
    modelOptions,
    responseModeOptions,
    selectedModelTier,
    responseMode,
    showUpgradeFooter,
    upgradePlanName,
    upsellPath,
    onUpgrade,
    onSelectModel,
    onSelectResponseMode,
    onClose,
}: ModelModePanelProps) => {
    const isSheet = layout === 'sheet';
    // With the Lumo 2026 plans every plan has chat limits, so the footer can't promise unlimited chats.
    const isLumoPlans2026 = useFlag('LumoPlans2026');

    let handleUpgradeClick: (() => void) | undefined;
    if (onUpgrade) {
        handleUpgradeClick = () => {
            sendUpgradeButtonClickedEvent({
                feature: LUMO_UPSELL_PATHS.COMPOSER_MODEL_SELECTOR,
                to: 'modal',
            });
            onUpgrade();
            onClose?.();
        };
    } else if (upsellPath) {
        handleUpgradeClick = () => {
            sendUpgradeButtonClickedEvent({
                feature: LUMO_UPSELL_PATHS.COMPOSER_MODEL_SELECTOR,
                to: 'path',
            });
            onClose?.();
        };
    }

    return (
        <div
            className={clsx(
                'model-mode-picker flex flex-column flex-nowrap w-full',
                !isSheet && 'model-mode-picker--dropdown border radius-16 lumo-bg-panel-elevated lumo-elevation-3'
            )}
        >
            <div
                className={clsx(
                    'model-mode-panel flex flex-column flex-nowrap w-full overflow-hidden',
                    !isSheet && 'model-mode-panel--dropdown radius-12 lumo-bg-panel-elevated',
                    !isSheet && showUpgradeFooter && 'model-mode-panel--with-upgrade-footer'
                )}
            >
                <div className={clsx('flex flex-column flex-nowrap w-full', isSheet ? 'px-4 pb-4' : 'p-3')}>
                    <div className="model-mode-section flex flex-column flex-nowrap gap-1 pb-3">
                        <span className="model-mode-section-title p-2 lumo-title-small lumo-color-glyph">{c(
                            'collider_2025: Label'
                        ).t`AI model`}</span>
                        {modelOptions.map((option) => {
                            const isDisabled = option.isDisabled?.() ?? false;

                            return (
                                <ModelOptionRow
                                    key={option.tier}
                                    option={option}
                                    isSelected={selectedModelTier === option.tier}
                                    isDisabled={isDisabled}
                                    onSelect={() => onSelectModel(option.tier)}
                                />
                            );
                        })}
                    </div>
                    <hr />

                    <div className={clsx('model-mode-section flex flex-column flex-nowrap', isSheet && 'gap-1')}>
                        <span className="model-mode-section-title p-2 lumo-title-small lumo-color-glyph">{c(
                            'collider_2025: Label'
                        ).t`Answer mode`}</span>
                        {isSheet ? (
                            responseModeOptions.map((option) => {
                                return (
                                    <ResponseModeOptionRow
                                        key={option.mode}
                                        option={option}
                                        isSelected={responseMode === option.mode}
                                        onSelect={() => onSelectResponseMode(option.mode)}
                                    />
                                );
                            })
                        ) : (
                            <div
                                className="model-mode-response-grid grid grid-cols-2 gap-2 w-full"
                                role="tablist"
                                aria-label={c('collider_2025: Label').t`Answer mode`}
                            >
                                {responseModeOptions.map((option) => {
                                    return (
                                        <ResponseModeRow
                                            key={option.mode}
                                            option={option}
                                            isActive={responseMode === option.mode}
                                            onSelect={() => onSelectResponseMode(option.mode)}
                                        />
                                    );
                                })}
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {showUpgradeFooter && (
                <div
                    className={clsx(
                        'model-mode-upgrade flex flex-nowrap items-center gap-2 min-w-0 px-4 pb-3',
                        isSheet ? 'mx-4 mb-4 pt-3 radius-12' : 'pt-6'
                    )}
                >
                    <p className="model-mode-upgrade-text min-w-0 m-0 lumo-label-small lumo-color-glyph">
                        {upgradePlanName
                            ? // translator: ${upgradePlanName} is the higher Lumo tier with a larger message allowance.
                              c('collider_2025:Info').t`Upgrade to ${upgradePlanName} for more messages.`
                            : isLumoPlans2026
                              ? c('collider_2025: Info')
                                    .t`Upgrade for higher chat limits, projects, larger file uploads, and more.`
                              : c('collider_2025: Info')
                                    .t`Upgrade for unlimited chats, projects, larger file uploads, and more.`}
                    </p>
                    <BasicUpgradeButton
                        className="model-mode-upgrade-button lumo-body-small"
                        size="small"
                        path={upsellPath}
                        onClick={handleUpgradeClick}
                    />
                </div>
            )}
        </div>
    );
};

export const buildModelModeOptions = (
    remainingLimits: Pick<LumoRemainingLimits, 'lite' | 'max'> | null,
    isMaxAvailableByFlag: boolean,
    isApertusEnabled: boolean,
    isPreviewEnabled = false
): ModelModeOption[] => [
    ...(isApertusEnabled
        ? [
              {
                  tier: 'apertus-15' as const,
                  getLabel: () => 'Apertus 1.5 🇨🇭',
                  getShortLabel: () => 'Apertus',
                  getDescription: () =>
                      c('collider_2025: Description').t`Fully open, Swiss-made model for lighter tasks`,
                  getRemaining: () => remainingLimits?.lite,
                  isDisabled: () => isLimitExhausted(remainingLimits?.lite),
              },
          ]
        : []),
    {
        tier: 'lumo-lite',
        getLabel: () => `${LUMO_SHORT_APP_NAME} 2.0 Lite`,
        getShortLabel: () => `Lite`,
        getDescription: () => c('collider_2025: Description').t`Lightweight model for everyday tasks`,
        getRemaining: () => remainingLimits?.lite,
        isDisabled: () => isLimitExhausted(remainingLimits?.lite),
    },
    {
        tier: 'lumo-max',
        getLabel: () => `${LUMO_SHORT_APP_NAME} 2.0 Max`,
        getShortLabel: () => `Max`,
        getDescription: () =>
            isMaxAvailableByFlag
                ? c('collider_2025: Description').t`High-performance model for complex tasks`
                : c('collider_2025: Description').t`Temporarily unavailable due to high load`,
        getRemaining: () => remainingLimits?.max,
        getUnavailableReason: () => (!isMaxAvailableByFlag ? 'high-load' : null),
        isDisabled: () => !isModelTierSelectable('lumo-max', remainingLimits, { isMaxAvailable: isMaxAvailableByFlag }),
    },
    ...(isPreviewEnabled
        ? [
              {
                  tier: 'lumo-preview' as const,
                  getLabel: () => `${getModelDisplayName('lumo-preview')} ✨`,
                  getShortLabel: () => `Preview`,
                  getDescription: () => c('collider_2025: Description').t`Internal preview of an upcoming model`,
              },
          ]
        : []),
];
