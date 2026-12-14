import { useMemo, useRef, useState } from 'react';

import { clsx } from 'clsx';

import { Button } from '@proton/atoms/Button/Button';
import { DropdownSizeUnit } from '@proton/components/components/dropdown/utils';
import { LUMO_UPSELL_PATHS } from '@proton/shared/lib/constants';

import { useLumoPlanOptions } from '../../features/plan/useLumoPlanOptions';
import { useIsLumoSmallScreen } from '../../hooks/useIsLumoSmallScreen';
import { useLumoFlags } from '../../hooks/useLumoFlags';
import { useLumoPlan } from '../../hooks/useLumoPlan';
import { useMaxModelAvailability } from '../../hooks/useMaxModelAvailability';
import { getSelectedModelTier, useModelTier } from '../../providers/ModelTierProvider';
import { useLumoDispatch } from '../../redux/hooks';
import { clearTierErrors } from '../../redux/slices/meta/errors';
import { isAnyModelLimitExhausted, isModelTierSelectable, useRemainingLimits } from '../../services/usageLimitsStore';
import useLumoPlusUpsellButtonConfig from '../../upsells/useLumoPlusUpsellButtonConfig';
import { LumoIcon } from '../LumoIcon/LumoIcon';
import { ModelModeBottomSheet } from './ModelModeBottomSheet';
import { ModelModePanel, buildModelModeOptions, getResponseModeOptions } from './ModelModePanel';
import { MenuDropdown } from './components/MenuDropdown';
import { useNativeComposerModelTierApi } from './hooks/useNativeComposerModelTierApi';

import './ModelModeDropdown.scss';

interface UpgradeFooterInput {
    hasLumoPlus: boolean;
    /** The higher plan sold here (`useLumoPlanOptions`); undefined when there is none, such as for Ultra. */
    upgradePlanName: string | undefined;
    /** The upgrade button has somewhere to go (`useLumoPlusUpsellButtonConfig`). */
    hasUpgradeTarget: boolean;
    /** Lite or Max has no messages left. */
    anyModelRanOut: boolean;
}

/**
 * The picker's upgrade footer. Users without a Lumo seat always see it, including when every model has run out.
 * Paid users see it only once a model has run out, and only when a higher plan is sold to them (Basic, Plus).
 */
export const shouldShowModelPickerUpgrade = ({
    hasLumoPlus,
    upgradePlanName,
    hasUpgradeTarget,
    anyModelRanOut,
}: UpgradeFooterInput) => {
    if (!hasUpgradeTarget) {
        return false;
    }
    if (!hasLumoPlus) {
        return true;
    }
    return Boolean(upgradePlanName) && anyModelRanOut;
};

export const ModelModeDropdown = () => {
    const { modelTier, setModelTier, responseMode, setResponseMode } = useModelTier();
    const { hasLumoPlus } = useLumoPlan();
    const { upgradePlanName } = useLumoPlanOptions();
    const { isMaxAvailableByFlag } = useMaxModelAvailability();
    const { apertusModelAvailable, previewModelAvailable } = useLumoFlags();
    const { isSmallScreen } = useIsLumoSmallScreen();
    const dispatch = useLumoDispatch();
    const remainingLimits = useRemainingLimits();
    const upsellConfig = useLumoPlusUpsellButtonConfig(LUMO_UPSELL_PATHS.COMPOSER_MODEL_SELECTOR);
    const [isOpen, setIsOpen] = useState(false);
    const triggerRef = useRef<HTMLButtonElement>(null);

    const modelOptions = useMemo(
        () =>
            buildModelModeOptions(remainingLimits, isMaxAvailableByFlag, apertusModelAvailable, previewModelAvailable),
        [remainingLimits, isMaxAvailableByFlag, apertusModelAvailable, previewModelAvailable]
    );
    const responseModeOptions = getResponseModeOptions();
    const selectedModelTier = getSelectedModelTier(modelTier);
    const currentModelOption = modelOptions.find((option) => option.tier === selectedModelTier) ?? modelOptions[0];

    useNativeComposerModelTierApi(modelTier, setModelTier, responseMode, setResponseMode);

    const showUpgradeFooter = shouldShowModelPickerUpgrade({
        hasLumoPlus,
        upgradePlanName,
        hasUpgradeTarget: Boolean(upsellConfig?.onUpgrade || upsellConfig?.path),
        anyModelRanOut: isAnyModelLimitExhausted(remainingLimits),
    });

    const handleSelectModel = (tier: typeof selectedModelTier) => {
        setModelTier(tier);
        if (
            isModelTierSelectable(tier, remainingLimits, {
                isMaxAvailable: isMaxAvailableByFlag,
                isApertusEnabled: apertusModelAvailable,
                isPreviewEnabled: previewModelAvailable,
            })
        ) {
            dispatch(clearTierErrors());
        }
        setIsOpen(false);
    };

    const panelProps = {
        modelOptions,
        responseModeOptions,
        selectedModelTier,
        responseMode,
        showUpgradeFooter,
        // Paid users are sold a specific plan; free users keep the general footer copy.
        upgradePlanName: hasLumoPlus ? upgradePlanName : undefined,
        upsellPath: upsellConfig?.path,
        onUpgrade: upsellConfig?.onUpgrade,
        onSelectModel: handleSelectModel,
        onSelectResponseMode: setResponseMode,
        onClose: () => setIsOpen(false),
    };

    return (
        <>
            <Button
                ref={triggerRef}
                shape="ghost"
                size="small"
                className={clsx(
                    'model-mode-trigger flex flex-row flex-nowrap shrink-0 items-center gap-1 px-2 py-1 border-0 radius-full lumo-body-small lumo-color-glyph',
                    isOpen && 'lumo-bg-control-fill'
                )}
                aria-expanded={isOpen}
                onClick={() => setIsOpen((prev) => !prev)}
            >
                <span className={!isSmallScreen ? 'hidden sm:block' : undefined}>
                    <span className="model-mode-trigger__label">{currentModelOption.getLabel()}</span>
                    <span className="model-mode-trigger__short-label">{currentModelOption.getShortLabel()}</span>
                </span>
                <LumoIcon name="ChevronDown" width={12} height={12} />
            </Button>

            {isSmallScreen ? (
                <ModelModeBottomSheet open={isOpen} onClose={() => setIsOpen(false)}>
                    <ModelModePanel layout="sheet" {...panelProps} />
                </ModelModeBottomSheet>
            ) : (
                <MenuDropdown
                    isOpen={isOpen}
                    anchorRef={triggerRef}
                    onClose={() => setIsOpen(false)}
                    placement="top-end"
                    className="model-mode-dropdown"
                    autoClose={false}
                    size={{
                        width: '26rem',
                        height: DropdownSizeUnit.Dynamic,
                    }}
                >
                    <ModelModePanel layout="dropdown" {...panelProps} />
                </MenuDropdown>
            )}
        </>
    );
};
