import type { ComponentPropsWithoutRef, ReactNode } from 'react';

import { c } from 'ttag';

import { getAddonConfigByName } from '@proton/payments/core/addon/addons';
import type { AddonFlags, CustomizerCopyContext } from '@proton/payments/core/addon/interfaces';
import { type ADDON_NAMES, ADDON_PREFIXES, FREE_SUBSCRIPTION } from '@proton/payments/core/constants';
import type { CouponConfigMetadata } from '@proton/payments/core/coupon-config/interface';
import type { Currency, Cycle, PlanIDs } from '@proton/payments/core/interface';
import { getAddonType, hasAddonFromPlanIDs } from '@proton/payments/core/plan/addons';
import { setQuantity } from '@proton/payments/core/planIDs';
import { type MaybeFreeSubscription, getPlanIDs } from '@proton/payments/core/subscription/helpers';
import type { MultiSubscriptionContext } from '@proton/payments/core/subscription/multi-subscription-context';
import { SelectedPlan } from '@proton/payments/core/subscription/selected-plan';
import type { PaymentTelemetryContext } from '@proton/payments/telemetry/helpers';
import type { Audience } from '@proton/shared/lib/interfaces/Subscription';
import type { PlansMap } from '@proton/shared/lib/payments/plan/interface';
import { MailFeatureFlag } from '@proton/unleash/Flags';
import { useFlag } from '@proton/unleash/useFlag';
import clsx from '@proton/utils/clsx';

import Price from '../../../components/price/Price';
import ScribeAddon from '../ScribeAddon';
import { IPsNumberCustomiser } from './IPsNumberCustomiser';
import LumoAddon from './LumoAddon';
import MeetAddon from './MeetAddon';
import { NumberCustomiser } from './NumberCustomiser';
import type { CustomiserMode, SharedAddonCustomizerProps } from './addonCustomizerHelpers';
import { computeAddonCustomizerItems } from './addonCustomizerHelpers';
import { useCheckoutAddonsPlacement } from './useCheckoutAddonsPlacement';

import './ProtonPlanCustomizer.scss';

interface AddonCustomizerProps {
    addonName: ADDON_NAMES;
    selectedPlan: SelectedPlan;
    onChangePlanIDs: (planIDs: PlanIDs) => void;
    showUsersTooltip?: boolean;
    audience?: Audience;
    mode: CustomiserMode;
    telemetryContext: PaymentTelemetryContext;
    sharedAddonCustomizerProps: SharedAddonCustomizerProps;
    memberCount: number;
    condensed?: boolean;
}

type AddonRenderer = (props: AddonCustomizerProps) => ReactNode;

// Shared price element for the seat-style addons (scribe/lumo/meet).
const getAddonPriceComponent = (
    { selectedPlan: { currency, cycle }, sharedAddonCustomizerProps: { addon } }: AddonCustomizerProps,
    perUser: boolean
) => (
    <Price
        key={`${addon.Name}-1`}
        currency={currency}
        suffix={perUser ? c('Suffix for price').t`per user per month` : c('Suffix for price').t`per month`}
    >
        {(addon.Pricing[cycle] || 0) / cycle}
    </Price>
);

const getNumberCustomizerComponent: AddonRenderer = ({
    addonName,
    memberCount,
    showUsersTooltip,
    sharedAddonCustomizerProps,
}) => {
    const customizerCopy = getAddonConfigByName(addonName)?.customizerCopy;
    if (!customizerCopy) {
        return null;
    }
    const ctx: CustomizerCopyContext = { addonName, memberCount, showUsersTooltip };
    return (
        <NumberCustomiser
            key={sharedAddonCustomizerProps.addon.Name}
            label={customizerCopy.label(ctx)}
            tooltip={customizerCopy.tooltip?.(ctx)}
            {...sharedAddonCustomizerProps}
        />
    );
};

const getIpCustomizerComponent: AddonRenderer = ({ selectedPlan, sharedAddonCustomizerProps }) => (
    <IPsNumberCustomiser
        key={`${sharedAddonCustomizerProps.addon.Name}-ips`}
        {...sharedAddonCustomizerProps}
        selectedPlan={selectedPlan}
    />
);

const getScribeAddonComponent: AddonRenderer = (props) => {
    const { onChangePlanIDs, selectedPlan, showUsersTooltip, audience, mode, sharedAddonCustomizerProps } = props;
    const { addon, max } = sharedAddonCustomizerProps;
    return (
        <ScribeAddon
            key={`${addon.Name}-size`}
            price={getAddonPriceComponent(props, true)}
            onAddScribe={() => {
                onChangePlanIDs(setQuantity(selectedPlan.planIDs, addon.Name, max));
            }}
            showTooltip={showUsersTooltip}
            audience={audience}
            mode={mode}
            {...sharedAddonCustomizerProps}
        />
    );
};

const getLumoAddonComponent: AddonRenderer = (props) => {
    const { onChangePlanIDs, selectedPlan, telemetryContext, sharedAddonCustomizerProps } = props;
    const { addon, max } = sharedAddonCustomizerProps;
    return (
        <LumoAddon
            key={`${addon.Name}-size`}
            price={getAddonPriceComponent(props, false)}
            onAddLumo={() => {
                onChangePlanIDs(setQuantity(selectedPlan.planIDs, addon.Name, max));
            }}
            telemetryContext={telemetryContext}
            condensed={props.condensed}
            {...sharedAddonCustomizerProps}
        />
    );
};

const getMeetAddonComponent: AddonRenderer = (props) => {
    const { onChangePlanIDs, selectedPlan, telemetryContext, sharedAddonCustomizerProps } = props;
    const { addon, max } = sharedAddonCustomizerProps;
    return (
        <MeetAddon
            key={`${addon.Name}-size`}
            price={getAddonPriceComponent(props, false)}
            onAddMeet={() => {
                onChangePlanIDs(setQuantity(selectedPlan.planIDs, addon.Name, max));
            }}
            onRemoveMeet={() => {
                onChangePlanIDs(setQuantity(selectedPlan.planIDs, addon.Name, 0));
            }}
            locked={selectedPlan.getTotal('MaxMembers') > 0}
            telemetryContext={telemetryContext}
            condensed={props.condensed}
            {...sharedAddonCustomizerProps}
        />
    );
};

const ADDON_RENDERERS_MAPPING: Record<ADDON_PREFIXES, AddonRenderer> = {
    [ADDON_PREFIXES.MEMBER]: getNumberCustomizerComponent,
    [ADDON_PREFIXES.DOMAIN]: getNumberCustomizerComponent,
    [ADDON_PREFIXES.IP]: getIpCustomizerComponent,
    [ADDON_PREFIXES.SCRIBE]: getScribeAddonComponent,
    [ADDON_PREFIXES.LUMO]: getLumoAddonComponent,
    [ADDON_PREFIXES.MEET]: getMeetAddonComponent,
    // MSP addon can't be added by a user, so we don't need to render it
    [ADDON_PREFIXES.MSP]: () => null,
};

const AddonCustomizer = (props: AddonCustomizerProps) => {
    const addonType = getAddonType(props.addonName);
    return addonType ? ADDON_RENDERERS_MAPPING[addonType](props) : null;
};

export interface Props extends ComponentPropsWithoutRef<'div'> {
    cycle: Cycle;
    currency: Currency;
    selectedPlanIDs: PlanIDs;
    onChangePlanIDs: (planIDs: PlanIDs) => void;
    plansMap: PlansMap;
    loading?: boolean;
    latestSubscription?: MaybeFreeSubscription;
    isTrialMode?: boolean;
    allowedAddonTypes?: ADDON_PREFIXES[];
    addonFlags: AddonFlags;
    couponConfig?: CouponConfigMetadata;
    mode?: CustomiserMode;
    showUsersTooltip?: boolean;
    audience?: Audience;
    separator?: boolean;
    telemetryContext: PaymentTelemetryContext;
    header?: ReactNode;
    multiSubscriptionContext: MultiSubscriptionContext;
}

const isOptionalAddon = (addonName: ADDON_NAMES) => {
    const addonType = getAddonType(addonName);
    return addonType === ADDON_PREFIXES.LUMO || addonType === ADDON_PREFIXES.MEET;
};

const getAddonCustomizerItems = (
    {
        cycle,
        mode,
        currency,
        onChangePlanIDs,
        selectedPlanIDs,
        plansMap,
        loading,
        latestSubscription = FREE_SUBSCRIPTION,
        isTrialMode = false,
        allowedAddonTypes,
        addonFlags = {},
        couponConfig,
        multiSubscriptionContext,
    }: Props,
    scribeToLumo: boolean
) =>
    computeAddonCustomizerItems({
        normalizedSelectedPlan: SelectedPlan.createNormalized(selectedPlanIDs, plansMap, cycle, currency),
        plansMap,
        cycle,
        loading,
        latestSubscription,
        isTrialMode,
        onChangePlanIDs,
        addonFlags,
        allowedAddonTypes,
        scribeToLumo,
        couponConfig,
        isSignup: mode === 'signup',
        multiSubscriptionContext,
    });

/**
 * Whether the checkout shows Meet or Lumo, from the same add-on items the customizer renders. An add-on the user
 * already has and cannot change renders nothing (NumberCustomiser), unless Meet is locked to the members.
 */
export const getHasOptionalAddonOffered = (props: Props) => {
    const isMeetLocked =
        SelectedPlan.createNormalized(props.selectedPlanIDs, props.plansMap, props.cycle, props.currency).getTotal(
            'MaxMembers'
        ) > 0;
    return getAddonCustomizerItems(props, false).some(
        ({ addonName, sharedAddonCustomizerProps: { value, min, max } }) => {
            if (!isOptionalAddon(addonName)) {
                return false;
            }
            const canChange = value === 0 || max === undefined || min === undefined || max > min;
            return canChange || (isMeetLocked && getAddonType(addonName) === ADDON_PREFIXES.MEET);
        }
    );
};

const useAddonCustomizerItems = (props: Props) => {
    const {
        cycle,
        mode,
        currency,
        onChangePlanIDs,
        selectedPlanIDs,
        plansMap,
        showUsersTooltip,
        audience,
        telemetryContext,
    } = props;
    const scribeToLumo = useFlag(MailFeatureFlag.ScribeToLumo);

    const normalizedSelectedPlan = SelectedPlan.createNormalized(selectedPlanIDs, plansMap, cycle, currency);
    const addonCustomizerItems = getAddonCustomizerItems(props, scribeToLumo);

    const renderItem = (
        {
            addonName,
            sharedAddonCustomizerProps,
            memberCount,
            preferredAddonType,
        }: (typeof addonCustomizerItems)[number],
        condensed?: boolean
    ) => (
        <AddonCustomizer
            key={addonName}
            addonName={addonName}
            selectedPlan={normalizedSelectedPlan}
            onChangePlanIDs={(planIDs) => {
                const normalizedPlanIDs = preferredAddonType
                    ? SelectedPlan.createNormalized(planIDs, plansMap, cycle, currency, preferredAddonType).planIDs
                    : planIDs;
                onChangePlanIDs(normalizedPlanIDs);
            }}
            showUsersTooltip={showUsersTooltip}
            audience={audience}
            mode={mode}
            telemetryContext={telemetryContext}
            sharedAddonCustomizerProps={sharedAddonCustomizerProps}
            memberCount={memberCount}
            condensed={condensed}
        />
    );

    return { addonCustomizerItems, renderItem };
};

export const ProtonPlanCustomizer = (props: Props) => {
    const {
        selectedPlanIDs,
        latestSubscription = FREE_SUBSCRIPTION,
        mode,
        className,
        separator = false,
        header,
        cycle,
        currency,
        onChangePlanIDs,
        plansMap,
        loading,
        isTrialMode,
        allowedAddonTypes,
        addonFlags,
        couponConfig,
        showUsersTooltip,
        audience,
        telemetryContext,
        multiSubscriptionContext,
        ...rest
    } = props;
    const { placement } = useCheckoutAddonsPlacement(selectedPlanIDs, mode);
    const { addonCustomizerItems, renderItem } = useAddonCustomizerItems(props);

    const ownedPlanIDs = [selectedPlanIDs, getPlanIDs(latestSubscription)];
    const isOwned = (addonName: ADDON_NAMES) => {
        const addonType = getAddonType(addonName);
        return !!addonType && ownedPlanIDs.some((planIDs) => hasAddonFromPlanIDs(addonType, planIDs));
    };
    const items = addonCustomizerItems.filter(({ addonName }) => {
        if (placement === 'default' || !isOptionalAddon(addonName)) {
            return true;
        }
        return placement === 'no-addons' && isOwned(addonName);
    });

    if (items.length === 0) {
        return null;
    }

    return (
        <>
            {header}
            <div
                className={clsx([
                    'plan-customiser flex flex-column gap-4',
                    separator && 'plan-customiser--separator',
                    className,
                ])}
                {...rest}
            >
                {items.map((item) => renderItem(item))}
            </div>
        </>
    );
};

const OptionalAddonsSection = ({ className, children }: { className?: string; children: ReactNode }) => (
    <div className={clsx(['optional-addons', className])} data-testid="optional-addons">
        <h3 className="text-sm text-semibold text-uppercase color-weak mb-2">{c('Label').t`Optional add-ons`}</h3>
        <div className="optional-addons-card border rounded-lg">{children}</div>
    </div>
);

/** Renders only in the `optional` arm of the CheckoutAddonsPlacement experiment. */
export const OptionalAddons = (props: Props) => {
    const { placement } = useCheckoutAddonsPlacement(props.selectedPlanIDs, props.mode);
    const { addonCustomizerItems, renderItem } = useAddonCustomizerItems(props);
    const optionalItems = addonCustomizerItems.filter(({ addonName }) => isOptionalAddon(addonName));

    if (placement !== 'optional' || (optionalItems.length === 0 && !props.children)) {
        return null;
    }

    return (
        <OptionalAddonsSection className={props.className}>
            {optionalItems.map((item) => (
                <div key={item.addonName} className="optional-addons-row">
                    {renderItem(item, true)}
                </div>
            ))}
            {props.children}
        </OptionalAddonsSection>
    );
};
