import { PLANS } from '@proton/payments/core/constants';
import { EntitlementName } from '@proton/payments/core/entitlements/entitlement-names';
import { EntitlementType } from '@proton/payments/core/entitlements/interface';
import { buildEntitlementCatalog, catalogEntry } from '@proton/payments/testing/buildEntitlementCatalog';

import { getLumoIncludedFeatures } from './lumoIncludedFeatures';
import { UNLIMITED_ENTITLEMENT_QUANTITY } from './lumoLimits';

type Quantities = Partial<Record<EntitlementName, number>>;

const unlimited = UNLIMITED_ENTITLEMENT_QUANTITY;

// Slim-API docs/bu/payments/plans/lumo-2026-plans.md, production runbook step 6.
const BASIC: Quantities = {
    [EntitlementName.LumoMaxModelDailyMessages]: 100,
    [EntitlementName.LumoWeeklyImages]: 100,
    [EntitlementName.LumoMaxSkills]: 5,
    [EntitlementName.LumoMaxProjects]: 5,
    [EntitlementName.LumoMaxSchedules]: 3,
    [EntitlementName.LumoMaxContextTokens]: 256000,
};
const PLUS: Quantities = {
    [EntitlementName.LumoMaxModelDailyMessages]: 200,
    [EntitlementName.LumoWeeklyImages]: 150,
    [EntitlementName.LumoMaxSkills]: unlimited,
    [EntitlementName.LumoMaxProjects]: unlimited,
    [EntitlementName.LumoMaxSchedules]: 10,
    [EntitlementName.LumoMaxContextTokens]: 256000,
};
const ULTRA: Quantities = {
    [EntitlementName.LumoMaxModelDailyMessages]: 1000,
    [EntitlementName.LumoWeeklyImages]: 200,
    [EntitlementName.LumoMaxSkills]: unlimited,
    [EntitlementName.LumoMaxProjects]: unlimited,
    [EntitlementName.LumoMaxSchedules]: 50,
    [EntitlementName.LumoMaxContextTokens]: 512000,
    [EntitlementName.LumoCode]: 1,
    [EntitlementName.LumoApi]: 1,
    [EntitlementName.LumoCredits]: 1,
};
const VISIONARY: Quantities = { ...ULTRA, [EntitlementName.LumoApi]: 0 };

const toGrants = (quantities: Quantities) => {
    return Object.entries(quantities).map(([name, quantity]) =>
        catalogEntry(name as EntitlementName, { Type: EntitlementType.Value, Quantity: quantity })
    );
};

const catalog = buildEntitlementCatalog({
    [PLANS.LUMO_BASIC]: toGrants(BASIC),
    [PLANS.LUMO]: toGrants(PLUS),
    [PLANS.LUMO_ULTRA]: toGrants(ULTRA),
    // Not a personal Lumo plan: never the reference, however high its limits.
    [PLANS.VISIONARY]: toGrants({ [EntitlementName.LumoWeeklyImages]: 9999 }),
});

const texts = (quantities: Quantities, withCatalog = true) => {
    return getLumoIncludedFeatures({
        quantityFor: (name) => quantities[name] ?? 0,
        catalog: withCatalog ? catalog : undefined,
    }).map(({ text }) => text);
};

it('ranks Visionary at the top of the personal plans, without API access it lacks', () => {
    expect(texts(VISIONARY)).toEqual([
        'Maximum usage',
        'Maximum image generation',
        'Unlimited Skills and Projects',
        'Maximum scheduled tasks',
        'Maximum context window',
        'Lumo Code',
    ]);
});

it('lists API access with its monthly credits for Ultra', () => {
    expect(texts(ULTRA)).toContain('API access, with included monthly credits');
});

it('ranks Plus below Ultra, except for its unlimited Skills and Projects', () => {
    expect(texts(PLUS)).toEqual([
        'More usage',
        'More image generation',
        'Unlimited Skills and Projects',
        'More scheduled tasks',
        'Larger context window',
    ]);
});

it('ranks Skills and Projects by the lower of the two', () => {
    expect(texts({ [EntitlementName.LumoMaxSkills]: unlimited, [EntitlementName.LumoMaxProjects]: 5 })).toEqual([
        'More Skills and Projects',
    ]);
});

it('lists the limits without a rank when the catalog is missing', () => {
    expect(texts(PLUS, false)).toEqual([
        'Daily messages with the Max model',
        'Image generation',
        'Unlimited Skills and Projects',
        'Scheduled tasks',
        'Larger context window',
    ]);
});

it('lists API access without credits when the plan grants none', () => {
    expect(texts({ [EntitlementName.LumoApi]: 1 })).toEqual(['API access']);
});

it('lists nothing without Lumo entitlements', () => {
    expect(texts({})).toEqual([]);
});
