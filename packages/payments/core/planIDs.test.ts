import type { Organization } from '@proton/shared/lib/interfaces/Organization';
import { getPlanNameFromIDs } from '@proton/shared/lib/payments/plan/helpers';
import type { Plan } from '@proton/shared/lib/payments/plan/interface';
import { SubscriptionPlatform } from '@proton/shared/lib/payments/subscription/constants';

import {
    buildLumoSubscription,
    buildMultiSubscriptionContext,
    buildMultiSubscriptionContextFromSubscription,
} from '../testing/buildMultiSubscriptionContext';
import { buildSubscription } from '../testing/buildSubscription';
import { PLANS_MAP, getLongTestPlans } from '../testing/data-plans';
import { ADDON_NAMES, ADDON_PREFIXES, PLANS } from './constants';
import type { PlanIDs } from './interface';
import {
    clearPlanIDs,
    getAddonsFromIDs,
    getPlanFromIDs,
    hasPlanIDs,
    planIDsPositiveDifference,
    setQuantity,
    switchPlan,
} from './planIDs';

const MOCK_ORGANIZATION = {} as Organization;

describe('hasPlanIDs', () => {
    it('should return true if plan IDs are set', () => {
        expect(
            hasPlanIDs({
                [PLANS.MAIL_PRO]: 1,
                [PLANS.VPN2024]: 0,
                [ADDON_NAMES.MEMBER_MAIL_PRO]: 3,
            })
        ).toEqual(true);

        expect(
            hasPlanIDs({
                [PLANS.MAIL_PRO]: 1,
            })
        ).toEqual(true);

        expect(
            hasPlanIDs({
                [PLANS.MAIL_PRO]: 1,
            })
        ).toEqual(true);

        expect(
            hasPlanIDs({
                [PLANS.MAIL_PRO]: 1,
                [ADDON_NAMES.MEMBER_MAIL_PRO]: -1,
            })
        ).toEqual(true);

        expect(
            hasPlanIDs({
                [ADDON_NAMES.MEMBER_MAIL_PRO]: 1,
            })
        ).toEqual(true);
    });

    it('should return false if plan IDs are not set', () => {
        expect(
            hasPlanIDs({
                [PLANS.MAIL_PRO]: 0,
            })
        ).toEqual(false);
        expect(
            hasPlanIDs({
                [PLANS.MAIL_PRO]: -1,
            })
        ).toEqual(false);
        expect(hasPlanIDs({})).toEqual(false);
    });
});

describe('setQuantity', () => {
    it('should set plan id quantity', () => {
        expect(
            setQuantity(
                {
                    [PLANS.MAIL_PRO]: 1,
                },
                PLANS.MAIL_PRO,
                0
            )
        ).toEqual({});
        expect(
            setQuantity(
                {
                    [PLANS.MAIL_PRO]: 1,
                    [ADDON_NAMES.MEMBER_MAIL_PRO]: 1,
                },
                ADDON_NAMES.MEMBER_MAIL_PRO,
                0
            )
        ).toEqual({
            [PLANS.MAIL_PRO]: 1,
        });
        expect(setQuantity({}, ADDON_NAMES.MEMBER_MAIL_PRO, 0)).toEqual({});
        expect(setQuantity({}, ADDON_NAMES.MEMBER_MAIL_PRO, 1)).toEqual({
            [ADDON_NAMES.MEMBER_MAIL_PRO]: 1,
        });
    });
});

describe('clearPlanIDs', () => {
    it('should remove useless key', () => {
        const planIDs = {
            [PLANS.MAIL_PRO]: 1,
            [PLANS.VPN2024]: 0,
            [ADDON_NAMES.MEMBER_MAIL_PRO]: 3,
        };
        expect(clearPlanIDs(planIDs)).toEqual({
            [PLANS.MAIL_PRO]: 1,
            [ADDON_NAMES.MEMBER_MAIL_PRO]: 3,
        });
    });
});

describe('switchPlan', () => {
    it('should remove previous plan', () => {
        const currentPlanIDs = { [PLANS.MAIL]: 1 };
        const newPlan = PLANS.VISIONARY;
        expect(
            switchPlan({
                multiSubscriptionContext: buildMultiSubscriptionContextFromSubscription(undefined),
                currentPlanIDs,
                newPlan,
                plans: getLongTestPlans(),
                organization: MOCK_ORGANIZATION,
            })
        ).toEqual({
            [PLANS.VISIONARY]: 1,
        });
    });

    it('transfers Meet seats when the current add-on is missing from the plan catalog', () => {
        expect(
            switchPlan({
                multiSubscriptionContext: buildMultiSubscriptionContextFromSubscription(undefined),
                currentPlanIDs: { [PLANS.MAIL]: 1, [ADDON_NAMES.MEET_MAIL]: 1 },
                newPlan: PLANS.FAMILY,
                plans: getLongTestPlans().filter(({ Name }) => Name !== ADDON_NAMES.MEET_MAIL),
                organization: MOCK_ORGANIZATION,
            })
        ).toEqual({ [PLANS.FAMILY]: 1, [ADDON_NAMES.MEET_FAMILY]: 6 });
    });

    it('should transfer domain addons', () => {
        const currentPlanIDs = { [PLANS.BUNDLE_PRO]: 1, [ADDON_NAMES.DOMAIN_BUNDLE_PRO]: 5 };
        const newPlan = PLANS.BUNDLE_PRO_2024;
        expect(
            switchPlan({
                multiSubscriptionContext: buildMultiSubscriptionContextFromSubscription(undefined),
                currentPlanIDs,
                newPlan,
                plans: getLongTestPlans(),
                organization: MOCK_ORGANIZATION,
            })
        ).toEqual({
            [PLANS.BUNDLE_PRO_2024]: 1,
            [ADDON_NAMES.DOMAIN_BUNDLE_PRO_2024]: 5,
        });
    });

    it('should transfer member addons', () => {
        const currentPlanIDs = { [PLANS.BUNDLE_PRO]: 1, [ADDON_NAMES.MEMBER_BUNDLE_PRO]: 5 };
        const newPlan = PLANS.BUNDLE_PRO_2024;
        expect(
            switchPlan({
                multiSubscriptionContext: buildMultiSubscriptionContextFromSubscription(undefined),
                currentPlanIDs,
                newPlan,
                plans: getLongTestPlans(),
                organization: MOCK_ORGANIZATION,
            })
        ).toEqual({
            [PLANS.BUNDLE_PRO_2024]: 1,
            [ADDON_NAMES.MEMBER_BUNDLE_PRO_2024]: 5,
        });
    });

    it('should transfer IP addons when switching from vpn biz to bundle pro', () => {
        const currentPlanIDs = { [PLANS.VPN_BUSINESS]: 1, [ADDON_NAMES.IP_VPN_BUSINESS]: 5 };
        const newPlan = PLANS.BUNDLE_PRO_2024;

        expect(
            switchPlan({
                multiSubscriptionContext: buildMultiSubscriptionContextFromSubscription(undefined),
                currentPlanIDs,
                newPlan,
                plans: getLongTestPlans(),
                organization: MOCK_ORGANIZATION,
            })
        ).toEqual({
            [PLANS.BUNDLE_PRO_2024]: 1,
            [ADDON_NAMES.MEMBER_BUNDLE_PRO_2024]: 1, // vpn biz has 2 members, bundle pro has 1 member, so we add an addon to match the difference
            [ADDON_NAMES.IP_BUNDLE_PRO_2024]: 6, // We expect 1 more than the IP_VPN_BUSINESS amount because one IP is included in that plan
        });
    });

    it('should transfer IP addons when switching from vpn biz to bundle pro when no IP addons have been included', () => {
        const currentPlanIDs = { [PLANS.VPN_BUSINESS]: 1 };
        const newPlan = PLANS.BUNDLE_PRO_2024;
        expect(
            switchPlan({
                multiSubscriptionContext: buildMultiSubscriptionContextFromSubscription(undefined),
                currentPlanIDs,
                newPlan,
                plans: getLongTestPlans(),
                organization: MOCK_ORGANIZATION,
            })
        ).toEqual({
            [PLANS.BUNDLE_PRO_2024]: 1,
            [ADDON_NAMES.MEMBER_BUNDLE_PRO_2024]: 1, // vpn biz has 2 members, bundle pro has 1 member, so we add an addon to match the difference
            [ADDON_NAMES.IP_BUNDLE_PRO_2024]: 1, // 1 IP is included in vpnbiz, so we need to add this
        });
    });

    it('should transfer IP addons when switching from bundle pro to vpn biz', () => {
        const currentPlanIDs = { [PLANS.BUNDLE_PRO_2024]: 1, [ADDON_NAMES.IP_BUNDLE_PRO_2024]: 5 };
        const newPlan = PLANS.VPN_BUSINESS;
        expect(
            switchPlan({
                multiSubscriptionContext: buildMultiSubscriptionContextFromSubscription(undefined),
                currentPlanIDs,
                newPlan,
                plans: getLongTestPlans(),
                organization: MOCK_ORGANIZATION,
            })
        ).toEqual({
            [PLANS.VPN_BUSINESS]: 1,
            [ADDON_NAMES.IP_VPN_BUSINESS]: 4,
        });
    });

    it('should not transfer addons', () => {
        const currentPlanIDs = { [PLANS.BUNDLE_PRO]: 1, [ADDON_NAMES.DOMAIN_BUNDLE_PRO]: 5 };
        const newPlan = PLANS.MAIL;
        expect(
            switchPlan({
                multiSubscriptionContext: buildMultiSubscriptionContextFromSubscription(undefined),
                currentPlanIDs,
                newPlan,
                plans: getLongTestPlans(),
                organization: MOCK_ORGANIZATION,
            })
        ).toEqual({
            [PLANS.MAIL]: 1,
        });
    });

    it('should transfer addons based on organization usage', () => {
        const currentPlanIDs = { [PLANS.MAIL_PRO]: 1 };
        const organization = { UsedAddresses: 16, UsedDomains: 11 } as Organization;
        const newPlan = PLANS.BUNDLE_PRO;
        expect(
            switchPlan({
                multiSubscriptionContext: buildMultiSubscriptionContextFromSubscription(undefined),
                currentPlanIDs,
                newPlan,
                plans: getLongTestPlans(),
                organization,
            })
        ).toEqual({
            [PLANS.BUNDLE_PRO]: 1,
            [ADDON_NAMES.MEMBER_BUNDLE_PRO]: 1,
            [ADDON_NAMES.DOMAIN_BUNDLE_PRO]: 1,
        });
    });

    // The member transfer takes Math.max across five org-usage resource terms (space/addresses/VPN/
    // members/calendars). Each case below pushes ONE term so it dominates, switching mailpro -> bundlepro
    // (same plan MaxMembers, so the plan-baseline term is 0). Target member addon 1member-bundlepro2022
    // grants: MaxSpace 1 TiB, MaxVPN 10, MaxCalendars 25, MaxMembers 1.
    describe('member addon transfer — organization usage terms', () => {
        const TIB = 1024 ** 4;
        const transferToBundlePro = (organization: Organization) =>
            switchPlan({
                multiSubscriptionContext: buildMultiSubscriptionContextFromSubscription(undefined),
                currentPlanIDs: { [PLANS.MAIL_PRO]: 1 },
                newPlan: PLANS.BUNDLE_PRO,
                plans: getLongTestPlans(),
                organization,
            });

        it('sizes members by used space (UsedSpace, single member)', () => {
            // diff = 4 TiB used − 1 TiB plan = 3 TiB; ceil(3 TiB / 1 TiB addon) = 3
            expect(transferToBundlePro({ UsedMembers: 1, UsedSpace: 4 * TIB } as Organization)).toEqual({
                [PLANS.BUNDLE_PRO]: 1,
                [ADDON_NAMES.MEMBER_BUNDLE_PRO]: 3,
            });
        });

        it('sizes members by assigned space when there are multiple members (AssignedSpace)', () => {
            // UsedMembers > 1 ⇒ impl reads AssignedSpace. diff = 3 TiB − 1 TiB = 2 TiB ⇒ 2 (dominates the
            // members term of 1 from UsedMembers=2).
            expect(transferToBundlePro({ UsedMembers: 2, AssignedSpace: 3 * TIB } as Organization)).toEqual({
                [PLANS.BUNDLE_PRO]: 1,
                [ADDON_NAMES.MEMBER_BUNDLE_PRO]: 2,
            });
        });

        it('sizes members by used VPN connections (UsedVPN)', () => {
            // diff = 45 − 10 = 35; ceil(35 / 10) = 4
            expect(transferToBundlePro({ UsedVPN: 45 } as Organization)).toEqual({
                [PLANS.BUNDLE_PRO]: 1,
                [ADDON_NAMES.MEMBER_BUNDLE_PRO]: 4,
            });
        });

        it('sizes members by used calendars (UsedCalendars)', () => {
            // diff = 130 − 25 = 105; ceil(105 / 25) = 5
            expect(transferToBundlePro({ UsedCalendars: 130 } as Organization)).toEqual({
                [PLANS.BUNDLE_PRO]: 1,
                [ADDON_NAMES.MEMBER_BUNDLE_PRO]: 5,
            });
        });

        it('sizes members by used members (UsedMembers)', () => {
            // diff = 7 − 1 = 6; ceil(6 / 1) = 6
            expect(transferToBundlePro({ UsedMembers: 7 } as Organization)).toEqual({
                [PLANS.BUNDLE_PRO]: 1,
                [ADDON_NAMES.MEMBER_BUNDLE_PRO]: 6,
            });
        });
    });

    it('should transfer scribe addons', () => {
        const currentPlanIDs = {
            [PLANS.BUNDLE_PRO_2024]: 1,
            [ADDON_NAMES.MEMBER_BUNDLE_PRO_2024]: 6,
            [ADDON_NAMES.MEMBER_SCRIBE_BUNDLE_PRO_2024]: 7,
        };
        const newPlan = PLANS.MAIL_PRO;

        const organization = {
            UsedAI: 0,
        } as Organization;

        expect(
            switchPlan({
                multiSubscriptionContext: buildMultiSubscriptionContextFromSubscription(undefined),
                currentPlanIDs,
                newPlan,
                plans: getLongTestPlans(),
                organization,
            })
        ).toEqual({
            [PLANS.MAIL_PRO]: 1,
            [ADDON_NAMES.MEMBER_MAIL_PRO]: 6,
            [ADDON_NAMES.MEMBER_SCRIBE_MAIL_PRO]: 7,
        });
    });

    it('should transfer lumo addons', () => {
        const currentPlanIDs = {
            [PLANS.BUNDLE_PRO_2024]: 1,
            [ADDON_NAMES.MEMBER_BUNDLE_PRO_2024]: 6,
            [ADDON_NAMES.LUMO_BUNDLE_PRO_2024]: 7,
        };
        const newPlan = PLANS.MAIL_PRO;

        const organization = {
            UsedLumo: 1,
            MaxLumo: 7,
        } as Organization;

        expect(
            switchPlan({
                multiSubscriptionContext: buildMultiSubscriptionContextFromSubscription(undefined),
                currentPlanIDs,
                newPlan,
                plans: getLongTestPlans(),
                organization,
            })
        ).toEqual({
            [PLANS.MAIL_PRO]: 1,
            [ADDON_NAMES.MEMBER_MAIL_PRO]: 6,
            [ADDON_NAMES.LUMO_MAIL_PRO]: 7,
        });
    });

    it('should not transfer too many lumo addons - Mail Plus', () => {
        const currentPlanIDs = {
            [PLANS.VISIONARY]: 1,
        };
        const newPlan = PLANS.MAIL;

        const organization = {
            UsedLumo: 0,
            MaxLumo: 6,
        } as Organization;

        expect(
            switchPlan({
                multiSubscriptionContext: buildMultiSubscriptionContextFromSubscription(undefined),
                currentPlanIDs,
                newPlan,
                plans: getLongTestPlans(),
                organization,
            })
        ).toEqual({
            [PLANS.MAIL]: 1,
            [ADDON_NAMES.LUMO_MAIL]: 1,
        });
    });

    it('should not transfer too many lumo addons - Duo', () => {
        const currentPlanIDs = {
            [PLANS.VISIONARY]: 1,
        };
        const newPlan = PLANS.DUO;

        const organization = {
            UsedLumo: 0,
            MaxLumo: 6,
        } as Organization;

        expect(
            switchPlan({
                multiSubscriptionContext: buildMultiSubscriptionContextFromSubscription(undefined),
                currentPlanIDs,
                newPlan,
                plans: getLongTestPlans(),
                organization,
            })
        ).toEqual({
            [PLANS.DUO]: 1,
            [ADDON_NAMES.LUMO_DUO]: 2,
        });
    });

    describe('with the Lumo purchase rules', () => {
        const organization = { UsedLumo: 1, MaxLumo: 1, UsedAI: 0 } as Organization;

        const switchFromLumoPlus = (newPlan: PLANS, lumoMultiSubscriptions: boolean) => {
            return switchPlan({
                currentPlanIDs: { [PLANS.LUMO]: 1 },
                newPlan,
                plans: getLongTestPlans(),
                organization,
                multiSubscriptionContext: buildMultiSubscriptionContext([], lumoMultiSubscriptions),
            });
        };

        it('gives a Lumo Plus subscriber picking Mail Plus no Lumo addon only with the flag on', () => {
            expect(switchFromLumoPlus(PLANS.MAIL, false)).toEqual({ [PLANS.MAIL]: 1, [ADDON_NAMES.LUMO_MAIL]: 1 });
            expect(switchFromLumoPlus(PLANS.MAIL, true)).toEqual({ [PLANS.MAIL]: 1 });
        });

        it('keeps transferring the Lumo addon to a multi-user plan with the flag on', () => {
            expect(switchFromLumoPlus(PLANS.DUO, true)).toEqual({ [PLANS.DUO]: 1, [ADDON_NAMES.LUMO_DUO]: 1 });
        });

        it('drops the Lumo addon when a holder picks another single-user plan, only with the flag on', () => {
            const switchHolderToUnlimited = (lumoMultiSubscriptions: boolean) => {
                return switchPlan({
                    currentPlanIDs: { [PLANS.MAIL]: 1, [ADDON_NAMES.LUMO_MAIL]: 1 },
                    newPlan: PLANS.BUNDLE,
                    plans: getLongTestPlans(),
                    organization,
                    multiSubscriptionContext: buildMultiSubscriptionContext([], lumoMultiSubscriptions),
                });
            };

            expect(switchHolderToUnlimited(false)).toEqual({ [PLANS.BUNDLE]: 1, [ADDON_NAMES.LUMO_BUNDLE]: 1 });
            expect(switchHolderToUnlimited(true)).toEqual({ [PLANS.BUNDLE]: 1 });
        });

        it('keeps the Lumo addon when a holder picks Family, as with the flag off', () => {
            const switchHolderToFamily = (lumoMultiSubscriptions: boolean) => {
                return switchPlan({
                    currentPlanIDs: { [PLANS.MAIL]: 1, [ADDON_NAMES.LUMO_MAIL]: 1 },
                    newPlan: PLANS.FAMILY,
                    plans: getLongTestPlans(),
                    organization,
                    multiSubscriptionContext: buildMultiSubscriptionContext([], lumoMultiSubscriptions),
                });
            };

            expect(switchHolderToFamily(true)).toEqual(switchHolderToFamily(false));
            expect(switchHolderToFamily(true)).toEqual({ [PLANS.FAMILY]: 1, [ADDON_NAMES.LUMO_FAMILY]: 1 });
        });

        it('keeps the Lumo addon a Mail Plus subscriber already holds with the flag on', () => {
            expect(
                switchPlan({
                    currentPlanIDs: { [PLANS.MAIL]: 1, [ADDON_NAMES.LUMO_MAIL]: 1 },
                    newPlan: PLANS.MAIL,
                    plans: getLongTestPlans(),
                    organization,
                    multiSubscriptionContext: buildMultiSubscriptionContext([]),
                })
            ).toEqual({ [PLANS.MAIL]: 1, [ADDON_NAMES.LUMO_MAIL]: 1 });
        });
    });

    it('should not transfer lumo addons if they are already included in the new plan', () => {
        const currentPlanIDs = { [PLANS.BUNDLE_PRO_2024]: 1, [ADDON_NAMES.LUMO_BUNDLE_PRO_2024]: 1 };
        const newPlan = PLANS.VISIONARY;
        const organization = {
            UsedLumo: 2,
            MaxLumo: 2,
        } as Organization;

        expect(
            switchPlan({
                multiSubscriptionContext: buildMultiSubscriptionContextFromSubscription(undefined),
                currentPlanIDs,
                newPlan,
                plans: getLongTestPlans(),
                organization,
            })
        ).toEqual({
            [PLANS.VISIONARY]: 1,
        });
    });

    describe('a web subscription with the Lumo addon', () => {
        const webMailPlusWithLumo = buildSubscription({ [PLANS.MAIL]: 1, [ADDON_NAMES.LUMO_MAIL]: 1 });
        const mobileLumoPlus = buildSubscription(PLANS.LUMO, { External: SubscriptionPlatform.iOS });

        it('should transfer the lumo addon to the new plan', () => {
            expect(
                switchPlan({
                    multiSubscriptionContext: buildMultiSubscriptionContext([webMailPlusWithLumo], false),
                    subscription: webMailPlusWithLumo,
                    newPlan: PLANS.BUNDLE,
                    plans: getLongTestPlans(),
                    organization: MOCK_ORGANIZATION,
                })
            ).toEqual({ [PLANS.BUNDLE]: 1, [ADDON_NAMES.LUMO_BUNDLE]: 1 });
        });

        it('should not transfer the lumo addon when another subscription of the user is lumo on mobile', () => {
            expect(
                switchPlan({
                    multiSubscriptionContext: buildMultiSubscriptionContext(
                        [webMailPlusWithLumo, mobileLumoPlus],
                        false
                    ),
                    subscription: webMailPlusWithLumo,
                    newPlan: PLANS.BUNDLE,
                    plans: getLongTestPlans(),
                    organization: MOCK_ORGANIZATION,
                })
            ).toEqual({ [PLANS.BUNDLE]: 1 });
        });

        it.each([PLANS.LUMO_BASIC, PLANS.LUMO, PLANS.LUMO_ULTRA])(
            'should not transfer the lumo addon next to a store %s subscription',
            (lumoPlan) => {
                const storeLumo = buildLumoSubscription(lumoPlan, { External: SubscriptionPlatform.iOS });

                expect(
                    switchPlan({
                        multiSubscriptionContext: buildMultiSubscriptionContext(
                            [webMailPlusWithLumo, storeLumo],
                            false
                        ),
                        subscription: webMailPlusWithLumo,
                        newPlan: PLANS.BUNDLE,
                        plans: getLongTestPlans(),
                        organization: MOCK_ORGANIZATION,
                    })
                ).toEqual({ [PLANS.BUNDLE]: 1 });
            }
        );

        it('should transfer the lumo addon next to a store Lumo Ultra subscription while the catalog is missing', () => {
            const storeLumoUltra = buildLumoSubscription(PLANS.LUMO_ULTRA, { External: SubscriptionPlatform.iOS });

            expect(
                switchPlan({
                    multiSubscriptionContext: {
                        lumoMultiSubscriptions: false,
                        subscriptions: [webMailPlusWithLumo, storeLumoUltra],
                        entitlementCatalog: undefined,
                    },
                    subscription: webMailPlusWithLumo,
                    newPlan: PLANS.BUNDLE,
                    plans: getLongTestPlans(),
                    organization: MOCK_ORGANIZATION,
                })
            ).toEqual({ [PLANS.BUNDLE]: 1, [ADDON_NAMES.LUMO_BUNDLE]: 1 });
        });
    });

    it('should not transfer addons if they are excluded', () => {
        const currentPlanIDs = {
            [PLANS.BUNDLE_PRO]: 1,
            [ADDON_NAMES.MEMBER_BUNDLE_PRO]: 5,
            [ADDON_NAMES.IP_BUNDLE_PRO]: 4,
            [ADDON_NAMES.DOMAIN_BUNDLE_PRO]: 3,
            [ADDON_NAMES.LUMO_BUNDLE_PRO]: 2,
            [ADDON_NAMES.MEMBER_SCRIBE_BUNDLE_PRO]: 1,
        };

        const newPlan = PLANS.BUNDLE_PRO_2024;
        expect(
            switchPlan({
                multiSubscriptionContext: buildMultiSubscriptionContextFromSubscription(undefined),
                currentPlanIDs: currentPlanIDs,
                newPlan,
                plans: getLongTestPlans(),
                organization: MOCK_ORGANIZATION,
                dontTransferAddons: new Set([ADDON_PREFIXES.MEMBER]),
            })
        ).toEqual({
            [PLANS.BUNDLE_PRO_2024]: 1,
            // [ADDON_NAMES.MEMBER_BUNDLE_PRO_2024]: 5, //member addons are excluded
            [ADDON_NAMES.IP_BUNDLE_PRO_2024]: 4,
            [ADDON_NAMES.DOMAIN_BUNDLE_PRO_2024]: 3,
            [ADDON_NAMES.LUMO_BUNDLE_PRO_2024]: 2,
            [ADDON_NAMES.MEMBER_SCRIBE_BUNDLE_PRO_2024]: 1,
        });
        expect(
            switchPlan({
                multiSubscriptionContext: buildMultiSubscriptionContextFromSubscription(undefined),
                currentPlanIDs: currentPlanIDs,
                newPlan,
                plans: getLongTestPlans(),
                organization: MOCK_ORGANIZATION,
                dontTransferAddons: ADDON_PREFIXES.MEMBER,
            })
        ).toEqual({
            [PLANS.BUNDLE_PRO_2024]: 1,
            // [ADDON_NAMES.MEMBER_BUNDLE_PRO_2024]: 5, //member addons are excluded
            [ADDON_NAMES.IP_BUNDLE_PRO_2024]: 4,
            [ADDON_NAMES.DOMAIN_BUNDLE_PRO_2024]: 3,
            [ADDON_NAMES.LUMO_BUNDLE_PRO_2024]: 2,
            [ADDON_NAMES.MEMBER_SCRIBE_BUNDLE_PRO_2024]: 1,
        });

        expect(
            switchPlan({
                multiSubscriptionContext: buildMultiSubscriptionContextFromSubscription(undefined),
                currentPlanIDs: currentPlanIDs,
                newPlan,
                plans: getLongTestPlans(),
                organization: MOCK_ORGANIZATION,
                dontTransferAddons: new Set([ADDON_PREFIXES.IP]),
            })
        ).toEqual({
            [PLANS.BUNDLE_PRO_2024]: 1,
            [ADDON_NAMES.MEMBER_BUNDLE_PRO_2024]: 5,
            // [ADDON_NAMES.IP_BUNDLE_PRO_2024]: 4, // IP addon is excluded
            [ADDON_NAMES.DOMAIN_BUNDLE_PRO_2024]: 3,
            [ADDON_NAMES.LUMO_BUNDLE_PRO_2024]: 2,
            [ADDON_NAMES.MEMBER_SCRIBE_BUNDLE_PRO_2024]: 1,
        });
        expect(
            switchPlan({
                multiSubscriptionContext: buildMultiSubscriptionContextFromSubscription(undefined),
                currentPlanIDs: currentPlanIDs,
                newPlan,
                plans: getLongTestPlans(),
                organization: MOCK_ORGANIZATION,
                dontTransferAddons: ADDON_PREFIXES.IP,
            })
        ).toEqual({
            [PLANS.BUNDLE_PRO_2024]: 1,
            [ADDON_NAMES.MEMBER_BUNDLE_PRO_2024]: 5,
            // [ADDON_NAMES.IP_BUNDLE_PRO_2024]: 4, // IP addon is excluded
            [ADDON_NAMES.DOMAIN_BUNDLE_PRO_2024]: 3,
            [ADDON_NAMES.LUMO_BUNDLE_PRO_2024]: 2,
            [ADDON_NAMES.MEMBER_SCRIBE_BUNDLE_PRO_2024]: 1,
        });

        expect(
            switchPlan({
                multiSubscriptionContext: buildMultiSubscriptionContextFromSubscription(undefined),
                currentPlanIDs: currentPlanIDs,
                newPlan,
                plans: getLongTestPlans(),
                organization: MOCK_ORGANIZATION,
                dontTransferAddons: new Set([ADDON_PREFIXES.DOMAIN]),
            })
        ).toEqual({
            [PLANS.BUNDLE_PRO_2024]: 1,
            [ADDON_NAMES.MEMBER_BUNDLE_PRO_2024]: 5,
            [ADDON_NAMES.IP_BUNDLE_PRO_2024]: 4,
            // [ADDON_NAMES.DOMAIN_BUNDLE_PRO_2024]: 3, // domain addon is excluded
            [ADDON_NAMES.LUMO_BUNDLE_PRO_2024]: 2,
            [ADDON_NAMES.MEMBER_SCRIBE_BUNDLE_PRO_2024]: 1,
        });
        expect(
            switchPlan({
                multiSubscriptionContext: buildMultiSubscriptionContextFromSubscription(undefined),
                currentPlanIDs: currentPlanIDs,
                newPlan,
                plans: getLongTestPlans(),
                organization: MOCK_ORGANIZATION,
                dontTransferAddons: ADDON_PREFIXES.DOMAIN,
            })
        ).toEqual({
            [PLANS.BUNDLE_PRO_2024]: 1,
            [ADDON_NAMES.MEMBER_BUNDLE_PRO_2024]: 5,
            [ADDON_NAMES.IP_BUNDLE_PRO_2024]: 4,
            // [ADDON_NAMES.DOMAIN_BUNDLE_PRO_2024]: 3, // domain addon is excluded
            [ADDON_NAMES.LUMO_BUNDLE_PRO_2024]: 2,
            [ADDON_NAMES.MEMBER_SCRIBE_BUNDLE_PRO_2024]: 1,
        });

        expect(
            switchPlan({
                multiSubscriptionContext: buildMultiSubscriptionContextFromSubscription(undefined),
                currentPlanIDs: currentPlanIDs,
                newPlan,
                plans: getLongTestPlans(),
                organization: MOCK_ORGANIZATION,
                dontTransferAddons: new Set([ADDON_PREFIXES.LUMO]),
            })
        ).toEqual({
            [PLANS.BUNDLE_PRO_2024]: 1,
            [ADDON_NAMES.MEMBER_BUNDLE_PRO_2024]: 5,
            [ADDON_NAMES.IP_BUNDLE_PRO_2024]: 4,
            [ADDON_NAMES.DOMAIN_BUNDLE_PRO_2024]: 3,
            // [ADDON_NAMES.LUMO_BUNDLE_PRO_2024]: 2, // lumo addon is excluded
            [ADDON_NAMES.MEMBER_SCRIBE_BUNDLE_PRO_2024]: 1,
        });
        expect(
            switchPlan({
                multiSubscriptionContext: buildMultiSubscriptionContextFromSubscription(undefined),
                currentPlanIDs: currentPlanIDs,
                newPlan,
                plans: getLongTestPlans(),
                organization: MOCK_ORGANIZATION,
                dontTransferAddons: ADDON_PREFIXES.LUMO,
            })
        ).toEqual({
            [PLANS.BUNDLE_PRO_2024]: 1,
            [ADDON_NAMES.MEMBER_BUNDLE_PRO_2024]: 5,
            [ADDON_NAMES.IP_BUNDLE_PRO_2024]: 4,
            [ADDON_NAMES.DOMAIN_BUNDLE_PRO_2024]: 3,
            // [ADDON_NAMES.LUMO_BUNDLE_PRO_2024]: 2, // lumo addon is excluded
            [ADDON_NAMES.MEMBER_SCRIBE_BUNDLE_PRO_2024]: 1,
        });

        expect(
            switchPlan({
                multiSubscriptionContext: buildMultiSubscriptionContextFromSubscription(undefined),
                currentPlanIDs: currentPlanIDs,
                newPlan,
                plans: getLongTestPlans(),
                organization: MOCK_ORGANIZATION,
                dontTransferAddons: new Set([ADDON_PREFIXES.SCRIBE]),
            })
        ).toEqual({
            [PLANS.BUNDLE_PRO_2024]: 1,
            [ADDON_NAMES.MEMBER_BUNDLE_PRO_2024]: 5,
            [ADDON_NAMES.IP_BUNDLE_PRO_2024]: 4,
            [ADDON_NAMES.DOMAIN_BUNDLE_PRO_2024]: 3,
            [ADDON_NAMES.LUMO_BUNDLE_PRO_2024]: 2,
            // [ADDON_NAMES.MEMBER_SCRIBE_BUNDLE_PRO_2024]: 1, // scribe addon is excluded
        });
        expect(
            switchPlan({
                multiSubscriptionContext: buildMultiSubscriptionContextFromSubscription(undefined),
                currentPlanIDs: currentPlanIDs,
                newPlan,
                plans: getLongTestPlans(),
                organization: MOCK_ORGANIZATION,
                dontTransferAddons: ADDON_PREFIXES.SCRIBE,
            })
        ).toEqual({
            [PLANS.BUNDLE_PRO_2024]: 1,
            [ADDON_NAMES.MEMBER_BUNDLE_PRO_2024]: 5,
            [ADDON_NAMES.IP_BUNDLE_PRO_2024]: 4,
            [ADDON_NAMES.DOMAIN_BUNDLE_PRO_2024]: 3,
            [ADDON_NAMES.LUMO_BUNDLE_PRO_2024]: 2,
            // [ADDON_NAMES.MEMBER_SCRIBE_BUNDLE_PRO_2024]: 1, // scribe addon is excluded
        });

        // exclude all addons
        expect(
            switchPlan({
                multiSubscriptionContext: buildMultiSubscriptionContextFromSubscription(undefined),
                currentPlanIDs: currentPlanIDs,
                newPlan,
                plans: getLongTestPlans(),
                organization: MOCK_ORGANIZATION,
                dontTransferAddons: new Set([
                    ADDON_PREFIXES.MEMBER,
                    ADDON_PREFIXES.IP,
                    ADDON_PREFIXES.DOMAIN,
                    ADDON_PREFIXES.LUMO,
                    ADDON_PREFIXES.SCRIBE,
                ]),
            })
        ).toEqual({
            [PLANS.BUNDLE_PRO_2024]: 1,
        });

        // exclude all addons
        expect(
            switchPlan({
                multiSubscriptionContext: buildMultiSubscriptionContextFromSubscription(undefined),
                currentPlanIDs: currentPlanIDs,
                newPlan,
                plans: getLongTestPlans(),
                organization: MOCK_ORGANIZATION,
                dontTransferAddons: true,
            })
        ).toEqual({
            [PLANS.BUNDLE_PRO_2024]: 1,
        });

        // exclude all addons
        expect(
            switchPlan({
                multiSubscriptionContext: buildMultiSubscriptionContextFromSubscription(undefined),
                currentPlanIDs: currentPlanIDs,
                newPlan,
                plans: getLongTestPlans(),
                organization: MOCK_ORGANIZATION,
                dontTransferAddons: [
                    ADDON_PREFIXES.MEMBER,
                    ADDON_PREFIXES.IP,
                    ADDON_PREFIXES.DOMAIN,
                    ADDON_PREFIXES.LUMO,
                    ADDON_PREFIXES.SCRIBE,
                ],
            })
        ).toEqual({
            [PLANS.BUNDLE_PRO_2024]: 1,
        });
    });

    it('should not transfer scribe addon when lumo is already transferred', () => {
        expect(
            switchPlan({
                multiSubscriptionContext: buildMultiSubscriptionContextFromSubscription(undefined),
                subscription: buildSubscription({
                    [PLANS.LUMO_BUSINESS]: 1,
                    [ADDON_NAMES.MEMBER_LUMO_BUSINESS]: 1,
                }),
                newPlan: PLANS.BUNDLE_PRO_2024,
                organization: {
                    ...MOCK_ORGANIZATION,
                    UsedMembers: 1,
                    AssignedSpace: 2671771648,
                    UsedSpace: 0,
                    UsedAddresses: 0,
                    UsedVPN: 0,
                    UsedCalendars: 0,
                    UsedDomains: 0,
                    UsedAI: 1,
                    MaxLumo: 2,
                },
                plans: getLongTestPlans(),
            })
        ).toEqual({
            [PLANS.BUNDLE_PRO_2024]: 1,
            [ADDON_NAMES.MEMBER_BUNDLE_PRO_2024]: 1,
            [ADDON_NAMES.LUMO_BUNDLE_PRO_2024]: 2,
        });
    });

    it('should transfer from Scribe to Lumo addons', () => {
        expect(
            switchPlan({
                multiSubscriptionContext: buildMultiSubscriptionContextFromSubscription(undefined),
                subscription: buildSubscription({
                    [PLANS.MAIL_BUSINESS]: 1,
                    [ADDON_NAMES.MEMBER_MAIL_BUSINESS]: 1,
                    [ADDON_NAMES.MEMBER_SCRIBE_MAIL_BUSINESS]: 2,
                }),
                newPlan: PLANS.LUMO_BUSINESS,
                organization: {
                    ...MOCK_ORGANIZATION,
                    UsedAI: 2,
                },
                plans: getLongTestPlans(),
            })
        ).toEqual({
            [PLANS.LUMO_BUSINESS]: 1,
            [ADDON_NAMES.MEMBER_LUMO_BUSINESS]: 1,
        });
    });

    it('should transfer the new addons', () => {
        expect(
            switchPlan({
                multiSubscriptionContext: buildMultiSubscriptionContextFromSubscription(
                    buildSubscription(PLANS.FAMILY)
                ),
                subscription: buildSubscription(PLANS.FAMILY),
                newPlanIDs: {
                    [PLANS.BUNDLE_PRO_2024]: 1,
                    [ADDON_NAMES.LUMO_BUNDLE_PRO_2024]: 1,
                },
                organization: {
                    ...MOCK_ORGANIZATION,
                    UsedAI: 1,
                },
                plans: getLongTestPlans(),
            })
        ).toEqual({
            [PLANS.BUNDLE_PRO_2024]: 1,
            // because Family has 6 members. Bundle pro has 1 member + 5 member addons.
            [ADDON_NAMES.MEMBER_BUNDLE_PRO_2024]: 5,
            [ADDON_NAMES.LUMO_BUNDLE_PRO_2024]: 1,
        });

        expect(
            switchPlan({
                multiSubscriptionContext: buildMultiSubscriptionContextFromSubscription(
                    buildSubscription(PLANS.FAMILY)
                ),
                subscription: buildSubscription(PLANS.FAMILY),
                newPlanIDs: {
                    [PLANS.BUNDLE_PRO_2024]: 1,
                    [ADDON_NAMES.LUMO_BUNDLE_PRO_2024]: 1,
                },
                organization: {
                    ...MOCK_ORGANIZATION,
                    UsedAI: 2,
                },
                plans: getLongTestPlans(),
            })
        ).toEqual({
            [PLANS.BUNDLE_PRO_2024]: 1,
            // because Family has 6 members. Bundle pro has 1 member + 5 member addons.
            [ADDON_NAMES.MEMBER_BUNDLE_PRO_2024]: 5,
            [ADDON_NAMES.LUMO_BUNDLE_PRO_2024]: 2,
        });
    });
});

describe('getPlanNameFromIDs', () => {
    it('should return the correct plan when it exists in planIDs', () => {
        const planIDs: PlanIDs = {
            [PLANS.BUNDLE_PRO]: 1,
        };

        const result = getPlanNameFromIDs(planIDs);
        expect(result).toEqual(PLANS.BUNDLE_PRO);
    });

    it('should return undefined when no plan exists in planIDs', () => {
        const planIDs: PlanIDs = {};

        const result = getPlanNameFromIDs(planIDs);
        expect(result).toBeUndefined();
    });

    it('should choose the plan instead of addons', () => {
        const planIDs: PlanIDs = {
            [ADDON_NAMES.MEMBER_BUNDLE_PRO]: 1,
            [ADDON_NAMES.DOMAIN_BUNDLE_PRO]: 1,
            [PLANS.BUNDLE_PRO]: 1,
        };

        const result = getPlanNameFromIDs(planIDs);
        expect(result).toEqual(PLANS.BUNDLE_PRO);
    });

    it('should return the correct plan name', () => {
        const planIDs: PlanIDs = {
            [PLANS.VPN_PRO]: 1,
            [ADDON_NAMES.MEMBER_VPN_PRO]: 12,
        };

        // these two checks are equivalent. I wanted to add them for expressiveness and readability
        expect(getPlanNameFromIDs(planIDs)).toEqual('vpnpro2023' as any);
        expect(getPlanNameFromIDs(planIDs)).toEqual(PLANS.VPN_PRO);
    });

    it('should return undefined if there are no plan IDs', () => {
        expect(getPlanNameFromIDs({})).toBeUndefined();
    });
});

describe('getPlanFromIDs', () => {
    it('should return the correct plan when it exists in planIDs', () => {
        const planIDs: PlanIDs = {
            [PLANS.BUNDLE_PRO]: 1,
        };

        const result = getPlanFromIDs(planIDs, PLANS_MAP);
        expect(result).toEqual(PLANS_MAP[PLANS.BUNDLE_PRO]);
    });

    it('should return undefined when no plan exists in planIDs', () => {
        const planIDs: PlanIDs = {};

        const result = getPlanFromIDs(planIDs, PLANS_MAP);
        expect(result).toBeUndefined();
    });

    it('should return the plan object even when addons are present', () => {
        const planIDs: PlanIDs = {
            [ADDON_NAMES.MEMBER_BUNDLE_PRO]: 1,
            [ADDON_NAMES.DOMAIN_BUNDLE_PRO]: 1,
            [PLANS.BUNDLE_PRO]: 1,
        };

        const result = getPlanFromIDs(planIDs, PLANS_MAP);
        expect(result).toEqual(PLANS_MAP[PLANS.BUNDLE_PRO]);
    });

    it('should return the correct plan for VPN Pro with addons', () => {
        const planIDs: PlanIDs = {
            [PLANS.VPN_PRO]: 1,
            [ADDON_NAMES.MEMBER_VPN_PRO]: 12,
        };

        const result = getPlanFromIDs(planIDs, PLANS_MAP);
        expect(result).toEqual(PLANS_MAP[PLANS.VPN_PRO]);
    });

    it('should return undefined if plansMap is empty', () => {
        const planIDs: PlanIDs = {
            [PLANS.BUNDLE_PRO]: 1,
        };

        const result = getPlanFromIDs(planIDs, {});
        expect(result).toBeUndefined();
    });
});

describe('planIDsPositiveDifference', () => {
    it('should return empty object if plans are undefined', () => {
        expect(planIDsPositiveDifference(null as any, null as any)).toEqual({});
        expect(planIDsPositiveDifference(null as any, {})).toEqual({});
        expect(planIDsPositiveDifference({}, null as any)).toEqual({});

        expect(planIDsPositiveDifference(undefined as any, undefined as any)).toEqual({});
        expect(planIDsPositiveDifference(undefined as any, {})).toEqual({});
        expect(planIDsPositiveDifference({}, undefined as any)).toEqual({});
    });

    it('should return empty object if plans are the same', () => {
        const planIDs = { [PLANS.MAIL_PRO]: 1, [ADDON_NAMES.MEMBER_MAIL_PRO]: 1 };
        expect(planIDsPositiveDifference(planIDs, planIDs)).toEqual({});
    });

    it('should return difference if it is positive', () => {
        const planIDs = { [PLANS.MAIL_PRO]: 1, [ADDON_NAMES.MEMBER_MAIL_PRO]: 1 };
        const newPlanIDs = { [PLANS.MAIL_PRO]: 1, [ADDON_NAMES.MEMBER_MAIL_PRO]: 2 };
        expect(planIDsPositiveDifference(planIDs, newPlanIDs)).toEqual({
            [ADDON_NAMES.MEMBER_MAIL_PRO]: 1,
        });
    });

    it('should NOT return difference if it is negative', () => {
        const planIDs = { [PLANS.MAIL_PRO]: 1, [ADDON_NAMES.MEMBER_MAIL_PRO]: 2 };
        const newPlanIDs = { [PLANS.MAIL_PRO]: 1, [ADDON_NAMES.MEMBER_MAIL_PRO]: 1 };
        expect(planIDsPositiveDifference(planIDs, newPlanIDs)).toEqual({});
    });

    it('should correctly transfer members from VPN_BUSINESS to vpnpassbiz2025', () => {
        const subscription = buildSubscription({
            // total 5 members: 2 in the plan + 3 in the addons
            [PLANS.VPN_BUSINESS]: 1,
            [ADDON_NAMES.MEMBER_VPN_BUSINESS]: 3,
        });

        const newPlan = PLANS.VPN_PASS_BUNDLE_BUSINESS;
        expect(
            switchPlan({
                multiSubscriptionContext: buildMultiSubscriptionContextFromSubscription(undefined),
                subscription,
                newPlan,
                plans: getLongTestPlans(),
                organization: MOCK_ORGANIZATION,
            })
        ).toEqual({
            // total 5 members: 1 in the plan + 4 in the addons
            [PLANS.VPN_PASS_BUNDLE_BUSINESS]: 1,
            [ADDON_NAMES.MEMBER_VPN_PASS_BUNDLE_BUSINESS]: 4,
            [ADDON_NAMES.IP_VPN_PASS_BUNDLE_BUSINESS]: 1,
        });
    });

    it('should correctly transfer members from VPN_BUSINESS to bundlepro2024', () => {
        const subscription = buildSubscription({
            // total 5 members: 2 in the plan + 3 in the addons
            [PLANS.VPN_BUSINESS]: 1,
            [ADDON_NAMES.MEMBER_VPN_BUSINESS]: 3,
        });

        const newPlan = PLANS.BUNDLE_PRO_2024;
        expect(
            switchPlan({
                multiSubscriptionContext: buildMultiSubscriptionContextFromSubscription(undefined),
                subscription,
                newPlan,
                plans: getLongTestPlans(),
                organization: MOCK_ORGANIZATION,
            })
        ).toEqual({
            // total 5 members: 1 in the plan + 4 in the addons
            [PLANS.BUNDLE_PRO_2024]: 1,
            [ADDON_NAMES.MEMBER_BUNDLE_PRO_2024]: 4,
            [ADDON_NAMES.IP_BUNDLE_PRO_2024]: 1,
        });
    });
});

describe('member addon transfer — space granted by other addons', () => {
    const GB = 1024 ** 3;
    const plans = getLongTestPlans();
    const memberPassBusiness = plans.find(({ Name }) => Name === ADDON_NAMES.MEMBER_PASS_BUSINESS) as Plan;
    const mspPassBusiness: Plan = {
        ...memberPassBusiness,
        Name: ADDON_NAMES.MSP_PASS_BUSINESS,
        MaxSpace: 10240 * GB,
        MaxMembers: 0,
        MaxAddresses: 0,
    };
    const plansWithMsp = [...plans, mspPassBusiness];

    it('should not buy member addons for the space that the MSP addon already grants', () => {
        const organization = {
            UsedMembers: 3,
            UsedSpace: 2275177,
            AssignedSpace: 1040 * GB,
        } as Organization;

        expect(
            switchPlan({
                multiSubscriptionContext: buildMultiSubscriptionContextFromSubscription(undefined),
                currentPlanIDs: {
                    [PLANS.PASS_BUSINESS]: 1,
                    [ADDON_NAMES.MEMBER_PASS_BUSINESS]: 20,
                    [ADDON_NAMES.MSP_PASS_BUSINESS]: 1,
                },
                newPlan: PLANS.PASS_BUSINESS,
                plans: plansWithMsp,
                organization,
            })
        ).toEqual({
            [PLANS.PASS_BUSINESS]: 1,
            [ADDON_NAMES.MEMBER_PASS_BUSINESS]: 20,
            [ADDON_NAMES.MSP_PASS_BUSINESS]: 1,
        });
    });

    it('should cover the space with member addons when the MSP addon is not available in the new plan', () => {
        const organization = {
            UsedMembers: 1,
            UsedSpace: 5000 * GB,
        } as Organization;
        const currentPlanIDs = { [PLANS.PASS_BUSINESS]: 1, [ADDON_NAMES.MSP_PASS_BUSINESS]: 1 };

        expect(
            switchPlan({
                multiSubscriptionContext: buildMultiSubscriptionContextFromSubscription(undefined),
                currentPlanIDs,
                newPlan: PLANS.PASS_BUSINESS,
                plans: plansWithMsp,
                organization,
            })
        ).toEqual({
            [PLANS.PASS_BUSINESS]: 1,
            [ADDON_NAMES.MSP_PASS_BUSINESS]: 1,
        });

        // bundlepro2024 has 1 TB in the plan and 1 TB per member addon: ceil((5000 GB - 1024 GB) / 1024 GB) = 4
        expect(
            switchPlan({
                multiSubscriptionContext: buildMultiSubscriptionContextFromSubscription(undefined),
                currentPlanIDs,
                newPlan: PLANS.BUNDLE_PRO_2024,
                plans: plansWithMsp,
                organization,
            })
        ).toEqual({
            [PLANS.BUNDLE_PRO_2024]: 1,
            [ADDON_NAMES.MEMBER_BUNDLE_PRO_2024]: 4,
        });
    });
});

describe('getAddonsFromIDs', () => {
    it('should return the correct addons from planIDs', () => {
        const planIDs: PlanIDs = { [PLANS.BUNDLE_PRO_2024]: 1, [ADDON_NAMES.MEMBER_BUNDLE_PRO_2024]: 1 };
        const result = getAddonsFromIDs(planIDs);
        expect(result).toEqual({ [ADDON_NAMES.MEMBER_BUNDLE_PRO_2024]: 1 });
    });

    it('should return empty object if there are no addons', () => {
        const planIDs: PlanIDs = { [PLANS.BUNDLE_PRO_2024]: 1 };
        const result = getAddonsFromIDs(planIDs);
        expect(result).toEqual({});
    });
});

describe('switchPlan Meet seats', () => {
    const switchFrom = (currentPlanIDs: PlanIDs, newPlan: PLANS) =>
        switchPlan({
            multiSubscriptionContext: buildMultiSubscriptionContextFromSubscription(undefined),
            currentPlanIDs,
            newPlan,
            plans: getLongTestPlans(),
            organization: MOCK_ORGANIZATION,
        });

    it.each([
        { newPlan: PLANS.DUO, meetAddon: ADDON_NAMES.MEET_DUO, users: 2 },
        { newPlan: PLANS.FAMILY, meetAddon: ADDON_NAMES.MEET_FAMILY, users: 6 },
        { newPlan: PLANS.PASS_FAMILY, meetAddon: ADDON_NAMES.MEET_PASS_FAMILY, users: 6 },
    ] as const)(
        'gives $newPlan one Meet seat per user from Mail Plus with 1 Meet seat',
        ({ newPlan, meetAddon, users }) => {
            expect(switchFrom({ [PLANS.MAIL]: 1, [ADDON_NAMES.MEET_MAIL]: 1 }, newPlan)).toEqual({
                [newPlan]: 1,
                [meetAddon]: users,
            });
        }
    );

    it('adds no Meet seat to Family from Mail Plus without Meet', () => {
        expect(switchFrom({ [PLANS.MAIL]: 1 }, PLANS.FAMILY)).toEqual({ [PLANS.FAMILY]: 1 });
    });

    it('caps the Meet seats of Family at the 1 user of Proton Unlimited', () => {
        expect(switchFrom({ [PLANS.FAMILY]: 1, [ADDON_NAMES.MEET_FAMILY]: 6 }, PLANS.BUNDLE)).toEqual({
            [PLANS.BUNDLE]: 1,
            [ADDON_NAMES.MEET_BUNDLE]: 1,
        });
    });

    it('keeps the Meet seats of Mail Professional when moving to Pass Professional', () => {
        expect(
            switchFrom(
                { [PLANS.MAIL_PRO]: 1, [ADDON_NAMES.MEMBER_MAIL_PRO]: 4, [ADDON_NAMES.MEET_MAIL_PRO]: 3 },
                PLANS.PASS_PRO
            )
        ).toEqual({ [PLANS.PASS_PRO]: 1, [ADDON_NAMES.MEMBER_PASS_PRO]: 4, [ADDON_NAMES.MEET_PASS_PRO]: 3 });
    });
});
