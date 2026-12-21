import type { ReactNode } from 'react';
import { useMemo } from 'react';

import { c } from 'ttag';

import { useEntitlementCatalogWhen, useEntitlementChecksForOrgAndUser } from '@proton/account/entitlementCatalog/hooks';
import { Card } from '@proton/atoms/Card/Card';
import { PLANS } from '@proton/payments/core/constants';
import type { LumoTierPlan } from '@proton/payments/core/subscription/lumo-purchase-rules';

import type { IconName } from '../../../components/LumoIcon/LumoIcon';
import { LumoIcon } from '../../../components/LumoIcon/LumoIcon';
import { getLumoIncludedFeatures } from '../lumoIncludedFeatures';

import './LumoIncludedPlanCard.scss';

const TIER_ICONS: Record<LumoTierPlan, IconName> = {
    [PLANS.LUMO_BASIC]: 'Sparkle',
    [PLANS.LUMO]: 'Plus',
    [PLANS.LUMO_ULTRA]: 'Zap',
};

/**
 * What the member's plan includes in Lumo, read from their entitlements. Renders nothing while they load, and when
 * the plan includes no Lumo features.
 */
const IncludedFeatureList = () => {
    const [entitlements, entitlementsLoading] = useEntitlementChecksForOrgAndUser();
    // The catalog only ranks the limits: without it, they are listed without a rank.
    const { entitlementCatalog, isLoading: catalogLoading } = useEntitlementCatalogWhen(!entitlementsLoading);

    const features = useMemo(() => {
        if (entitlementsLoading || catalogLoading) {
            return [];
        }
        return getLumoIncludedFeatures({
            quantityFor: (name) => entitlements.quantityForMember(name),
            catalog: entitlementCatalog,
        });
    }, [entitlements, entitlementsLoading, entitlementCatalog, catalogLoading]);

    if (features.length === 0) {
        return null;
    }

    return (
        <ul className="lumo-included-plan-card__features unstyled m-0">
            {features.map(({ id, icon, text }) => (
                <li key={id} className="flex flex-nowrap items-start gap-2.5 min-w-0">
                    <LumoIcon
                        name={icon}
                        size={16}
                        className="shrink-0 mt-0.5 lumo-color-glyph-brand-text"
                        aria-hidden="true"
                    />
                    <span className="lumo-body-medium lumo-color-glyph">{text}</span>
                </li>
            ))}
        </ul>
    );
};

interface LumoIncludedPlanCardProps {
    /** The plan's name, such as "Lumo Ultra" or "Visionary". */
    title: string;
    /** What the plan is for, such as "For coding and building". */
    description?: string;
    /** A short status line, such as when the plan renews. */
    note?: string;
    /** Shown next to the title, such as the link to manage the subscription. */
    action?: ReactNode;
    /** A Lumo tier gets its badge before the title. */
    tier?: LumoTierPlan;
}

/**
 * "Your plan": the user's plan and what it includes in Lumo, from their entitlements. For a Lumo plan, or a plan that
 * includes Lumo such as Visionary.
 */
export const LumoIncludedPlanCard = ({ title, description, note, action, tier }: LumoIncludedPlanCardProps) => (
    <section className="flex flex-column flex-nowrap shrink-0 gap-2">
        <h2 className="m-0 lumo-title-small">{c('collider_2025:Title').t`Your plan`}</h2>
        <Card
            padded={false}
            background={false}
            className="flex flex-column flex-nowrap gap-4 min-w-0 p-5 lumo-border-mid radius-16 lumo-bg-panel"
        >
            <div className="flex flex-nowrap items-start gap-3">
                {tier && (
                    <span
                        className="lumo-included-plan-card__tier-icon shrink-0 inline-flex items-center justify-center radius-8"
                        aria-hidden="true"
                    >
                        <LumoIcon name={TIER_ICONS[tier]} size={18} strokeWidth={1.75} />
                    </span>
                )}
                <div className="flex flex-column flex-nowrap flex-1 gap-1 min-w-0">
                    <h3 className="m-0 lumo-title-medium lumo-color-glyph-brand-text text-break">{title}</h3>
                    {description && <p className="m-0 lumo-body-medium lumo-color-glyph">{description}</p>}
                    {note && <p className="m-0 lumo-body-small lumo-color-glyph-mid">{note}</p>}
                </div>
                {action && <div className="shrink-0">{action}</div>}
            </div>
            <IncludedFeatureList />
        </Card>
    </section>
);
