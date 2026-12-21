import { OrganizationValueType } from '@proton/account/organization';
import { SubscriptionValueType } from '@proton/account/subscription';
import { ADDON_NAMES, CYCLE, FREE_SUBSCRIPTION, PLANS } from '@proton/payments/core/constants';
import {
    type Entitlement,
    type EntitlementCatalog,
    type EntitlementCatalogEntry,
    EntitlementScope,
    type Entitlements,
} from '@proton/payments/core/entitlements/interface';
import type { FreeSubscription, PlanIDs } from '@proton/payments/core/interface';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import { USER_ROLES } from '@proton/shared/lib/constants';
import type { OrganizationExtended } from '@proton/shared/lib/interfaces/Organization';
import type { UserModel } from '@proton/shared/lib/interfaces/User';
import type { Plan } from '@proton/shared/lib/payments/plan/interface';
import { SubscriptionPlatform } from '@proton/shared/lib/payments/subscription/constants';
import { getPlanName } from '@proton/shared/lib/payments/subscription/helpers/plan-info';
import { formatUser } from '@proton/shared/lib/user/helpers';

import type { AccountValues } from './planPreviewState';

interface SubscriptionSpec {
    planIDs: PlanIDs;
    cycle: CYCLE;
    external?: SubscriptionPlatform;
}

export interface Persona {
    id: string;
    label: string;
    group: string;
    /** Free: no plan. Admin: holds and reads the subscriptions. Member: of the organization, can't read them. */
    role: 'free' | 'admin' | 'member';
    /** A Lumo seat (`NumLumo`). */
    hasSeat: boolean;
    /** The subscriptions of the account, the first one primary. A member's are unreadable, so not shown to them. */
    subscriptions: SubscriptionSpec[];
}

const yearly = CYCLE.YEARLY;
const one = (plan: PLANS | ADDON_NAMES): PlanIDs => ({ [plan]: 1 });

export const PERSONAS: Persona[] = [
    { id: 'free', label: 'Free', group: 'Personal', role: 'free', hasSeat: false, subscriptions: [] },
    ...(
        [
            [PLANS.LUMO_BASIC, 'Lumo Basic'],
            [PLANS.LUMO, 'Lumo Plus'],
            [PLANS.LUMO_ULTRA, 'Lumo Ultra'],
        ] as const
    ).flatMap(([plan, name]) =>
        (
            [
                [CYCLE.MONTHLY, 'monthly'],
                [CYCLE.YEARLY, 'yearly'],
            ] as const
        ).map(([cycle, cycleName]): Persona => ({
            id: `${plan}-${cycleName}`,
            label: `${name}, ${cycleName}`,
            group: 'Personal',
            role: 'admin',
            hasSeat: true,
            subscriptions: [{ planIDs: one(plan), cycle }],
        }))
    ),
    {
        id: 'lumo-plus-app-store',
        label: 'Lumo Plus, App Store',
        group: 'Personal',
        role: 'admin',
        hasSeat: true,
        subscriptions: [{ planIDs: one(PLANS.LUMO), cycle: yearly, external: SubscriptionPlatform.iOS }],
    },
    {
        id: 'mail-plus-and-lumo-plus',
        label: 'Mail Plus + Lumo Plus (two subscriptions)',
        group: 'Several plans',
        role: 'admin',
        hasSeat: true,
        subscriptions: [
            { planIDs: one(PLANS.MAIL), cycle: yearly },
            { planIDs: one(PLANS.LUMO), cycle: yearly },
        ],
    },
    {
        id: 'unlimited-lumo-addon',
        label: 'Proton Unlimited + Lumo add-on',
        group: 'Several plans',
        role: 'admin',
        hasSeat: true,
        subscriptions: [{ planIDs: { [PLANS.BUNDLE]: 1, [ADDON_NAMES.LUMO_BUNDLE]: 1 }, cycle: yearly }],
    },
    {
        id: 'visionary',
        label: 'Visionary',
        group: 'Plans that include Lumo',
        role: 'admin',
        hasSeat: true,
        subscriptions: [{ planIDs: one(PLANS.VISIONARY), cycle: yearly }],
    },
    {
        id: 'visionary-and-lumo-plus',
        label: 'Visionary + Lumo Plus (two subscriptions)',
        group: 'Plans that include Lumo',
        role: 'admin',
        hasSeat: true,
        subscriptions: [
            { planIDs: one(PLANS.VISIONARY), cycle: yearly },
            { planIDs: one(PLANS.LUMO), cycle: yearly },
        ],
    },
    {
        id: 'visionary-member',
        label: 'Visionary member',
        group: 'Plans that include Lumo',
        role: 'member',
        hasSeat: true,
        subscriptions: [{ planIDs: one(PLANS.VISIONARY), cycle: yearly }],
    },
    {
        id: 'family-member',
        label: 'Proton Family member with Lumo',
        group: 'Plans that include Lumo',
        role: 'member',
        hasSeat: true,
        subscriptions: [{ planIDs: { [PLANS.FAMILY]: 1, [ADDON_NAMES.LUMO_FAMILY]: 1 }, cycle: yearly }],
    },
    {
        id: 'lumo-professional-admin',
        label: 'Lumo Professional admin',
        group: 'Business',
        role: 'admin',
        hasSeat: true,
        subscriptions: [{ planIDs: one(PLANS.LUMO_BUSINESS), cycle: yearly }],
    },
    {
        id: 'workspace-premium-member',
        label: 'Workspace Premium member with Lumo',
        group: 'Business',
        role: 'member',
        hasSeat: true,
        subscriptions: [{ planIDs: one(PLANS.BUNDLE_BIZ_2025), cycle: yearly }],
    },
    {
        id: 'drive-professional-admin',
        label: 'Drive Professional admin without Lumo',
        group: 'Business',
        role: 'admin',
        hasSeat: false,
        subscriptions: [{ planIDs: one(PLANS.DRIVE_BUSINESS), cycle: yearly }],
    },
];

/**
 * The test plan data has no Lumo Basic or Ultra: those subscriptions are built as Lumo Plus, then renamed. Its prices
 * are old ones, so each plan takes its price and currency from the real plans when they are loaded.
 */
const RENAMED_TIERS = [PLANS.LUMO_BASIC, PLANS.LUMO_ULTRA];

const buildPreviewSubscription = (
    { planIDs, cycle, external }: SubscriptionSpec,
    index: number,
    realPlans: Plan[]
): Subscription => {
    const renamedTier = RENAMED_TIERS.find((tier) => (planIDs[tier] ?? 0) > 0);
    const built = buildSubscription(
        { planIDs: renamedTier ? one(PLANS.LUMO) : planIDs, currency: 'EUR', cycle },
        { ID: `plan-preview-${index}`, External: external ?? SubscriptionPlatform.Default }
    );
    const plans = built.Plans.map((plan) => {
        const Name = renamedTier && plan.Name === PLANS.LUMO ? renamedTier : plan.Name;
        const real = realPlans.find((candidate) => candidate.Name === Name);
        return real
            ? {
                  ...plan,
                  Name,
                  Currency: real.Currency,
                  Pricing: real.Pricing,
                  Amount: real.Pricing[cycle] ?? plan.Amount,
              }
            : { ...plan, Name };
    });
    if (!plans.every((plan) => realPlans.some((real) => real.Name === plan.Name))) {
        return { ...built, Plans: plans };
    }
    const amount = plans.reduce((sum, plan) => sum + plan.Amount * plan.Quantity, 0);
    return {
        ...built,
        Plans: plans,
        Currency: plans[0].Currency,
        Amount: amount,
        RenewAmount: amount,
        BaseRenewAmount: amount,
        Discount: 0,
        RenewDiscount: 0,
    };
};

/** The grants of the account's plans and add-ons in the real catalog, the highest quantity of each. */
const buildEntitlements = (catalog: EntitlementCatalog, persona: Persona): Entitlements => {
    const names = new Set(persona.subscriptions.flatMap(({ planIDs }) => Object.keys(planIDs)));
    const entries = [...catalog.Plans, ...catalog.Addons]
        .filter((plan) => names.has(plan.Name))
        .flatMap((plan) => plan.Entitlements);

    const merged = new Map<string, EntitlementCatalogEntry>();
    for (const entry of entries) {
        const previous = merged.get(entry.Name);
        if (!previous || entry.Quantity > previous.Quantity) {
            merged.set(entry.Name, entry);
        }
    }
    const granted = [...merged.values()].map(
        ({ Name, Type, Quantity, Scope }) => ({ Name, Type, Quantity, Scope }) as Entitlement
    );

    return {
        OrganizationEntitlements: granted,
        UserEntitlements: [],
        // A member-assignable entitlement is the member's only when they were given it: here, with a Lumo seat.
        MemberEntitlements: persona.hasSeat
            ? granted.filter(({ Scope }) => Scope === EntitlementScope.MemberAssignable)
            : [],
    };
};

export const buildPersonaAccountValues = ({
    persona,
    realUser,
    realOrganization,
    catalog,
    realPlans,
}: {
    persona: Persona;
    realUser: UserModel;
    realOrganization: OrganizationExtended | undefined;
    catalog: EntitlementCatalog;
    /** The plans as the API prices them for the real user; the test prices otherwise. */
    realPlans: Plan[];
}): AccountValues => {
    const subscriptions = persona.subscriptions.map((spec, index) => buildPreviewSubscription(spec, index, realPlans));
    const [primary, ...secondary] = subscriptions;
    const isPaid = persona.role !== 'free';

    const user = formatUser({
        ...realUser,
        Role: { free: USER_ROLES.FREE_ROLE, admin: USER_ROLES.ADMIN_ROLE, member: USER_ROLES.MEMBER_ROLE }[
            persona.role
        ],
        Subscribed: Number(isPaid),
        NumLumo: Number(persona.hasSeat),
        Delinquent: 0,
    });

    // Members can't read the organization's subscription: they get the free one, as from the API.
    const subscription: AccountValues['subscription'] =
        primary && persona.role === 'admin'
            ? { value: { ...primary, SecondarySubscriptions: secondary }, type: SubscriptionValueType.complete }
            : { value: FREE_SUBSCRIPTION as FreeSubscription, type: SubscriptionValueType.dummy };

    // The organization comes from the primary plan, the one that holds members (Lumo is a second subscription).
    const organizationPlan = primary ? getPlanName(primary) : undefined;
    const organization: AccountValues['organization'] = {
        value: {
            ...(realOrganization ?? {}),
            Settings: realOrganization?.Settings ?? {},
            PlanName: isPaid ? organizationPlan : undefined,
        } as OrganizationExtended,
        type: isPaid ? OrganizationValueType.complete : OrganizationValueType.dummy,
    };

    return { user, subscription, organization, entitlements: buildEntitlements(catalog, persona) };
};
