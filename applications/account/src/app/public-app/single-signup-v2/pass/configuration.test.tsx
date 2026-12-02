import { render, screen } from '@testing-library/react';
import { createLocation } from 'history';

import { ADDON_NAMES, CYCLE, PLANS, TRIAL_MAX_USERS } from '@proton/payments/core/constants';
import { getTestPlans } from '@proton/payments/testing/data-plans';
import type { APP_NAMES } from '@proton/shared/lib/constants';
import { APPS } from '@proton/shared/lib/constants';
import { Audience } from '@proton/shared/lib/interfaces/Subscription';

import { SignupMode } from '../interface';
import { getSignupParameters } from '../signupParameters';
import { getPassConfiguration } from './configuration';

const openPassPlusSignup = (url: string) => {
    const signupParameters = getSignupParameters({
        toApp: APPS.PROTONPASS,
        visionarySignupEnabled: false,
        location: createLocation(url),
    });
    const passPlus = getTestPlans('EUR').find(({ Name }) => Name === PLANS.PASS);

    const { benefits } = getPassConfiguration({
        showPassFamily: true,
        mode: SignupMode.Default,
        audience: Audience.B2C,
        hideFreePlan: false,
        isLargeViewport: true,
        isPaidPass: true,
        isPaidPassVPNBundle: false,
        plan: passPlus,
        signupParameters,
    });
    render(<>{benefits}</>);
};

describe('Pass Plus signup benefits', () => {
    it('mentions the other products included', () => {
        openPassPlusSignup('/pass/signup?plan=pass2023');

        expect(screen.getByText('Mail, calendar, file storage, and VPN included')).toBeInTheDocument();
        expect(screen.getByText('Protected by Swiss privacy laws')).toBeInTheDocument();
    });

    it('hides the other products when the link asks to', () => {
        openPassPlusSignup('/pass/signup?plan=pass2023&hideIncludedProducts=true');

        expect(screen.queryByText(/VPN/)).not.toBeInTheDocument();
        expect(screen.getByText('Protected by Swiss privacy laws')).toBeInTheDocument();
    });
});

const autoTrial = {
    preSelectedPlan: PLANS.PASS_BUSINESS,
    trial: true,
    cardless: true,
    users: TRIAL_MAX_USERS,
    isPassB2BAutoTrial: true,
};

const getConfiguration = ({
    audience = Audience.B2B,
    preSelectedPlan,
    isPassB2BAutoTrialFlagEnabled = true,
    showPassBasic,
    users,
}: {
    audience?: Audience.B2B | Audience.B2C;
    preSelectedPlan?: string;
    isPassB2BAutoTrialFlagEnabled?: boolean;
    showPassBasic?: boolean;
    users?: number;
}) =>
    getPassConfiguration({
        showPassFamily: true,
        mode: SignupMode.Default,
        audience,
        hideFreePlan: false,
        isLargeViewport: true,
        isPaidPass: false,
        isPaidPassVPNBundle: false,
        plan: undefined,
        signupParameters: { preSelectedPlan, isPassB2BAutoTrialFlagEnabled, showPassBasic, users },
    });

describe('getPassConfiguration', () => {
    describe('Pass B2B auto-trial', () => {
        it.each([undefined, PLANS.PASS_BASIC])(
            'starts the cardless Pass Professional trial on the B2B audience (plan %p)',
            (preSelectedPlan) => {
                expect(getConfiguration({ preSelectedPlan }).signupParametersOverrides).toEqual(autoTrial);
            }
        );

        it.each([PLANS.PASS_PRO, PLANS.PASS_BUSINESS])(
            'backs off for another selected plan (%p)',
            (preSelectedPlan) => {
                expect(getConfiguration({ preSelectedPlan }).signupParametersOverrides).toBeUndefined();
            }
        );

        it('only applies to the B2B audience', () => {
            expect(getConfiguration({ audience: Audience.B2C }).signupParametersOverrides).toBeUndefined();
        });

        it.each([undefined, PLANS.PASS_BASIC])('does nothing while the flag is off (plan %p)', (preSelectedPlan) => {
            expect(
                getConfiguration({ preSelectedPlan, isPassB2BAutoTrialFlagEnabled: false }).signupParametersOverrides
                    ?.isPassB2BAutoTrial
            ).toBeUndefined();
        });

        it('starts the B2B audience tab on the trial while the flag is on', () => {
            const b2bTab = (isPassB2BAutoTrialFlagEnabled: boolean) =>
                getConfiguration({ audience: Audience.B2C, isPassB2BAutoTrialFlagEnabled }).audiences?.find(
                    ({ value }) => value === Audience.B2B
                );
            expect(b2bTab(true)).toMatchObject({ defaultPlan: PLANS.PASS_BUSINESS, trial: true });
            expect(b2bTab(false)).not.toHaveProperty('trial');
        });

        it('starts the trial with its maximum of users', () => {
            expect(getConfiguration({}).signupParametersOverrides?.users).toBe(TRIAL_MAX_USERS);
        });

        it('keeps the users set by the link', () => {
            expect(getConfiguration({ users: 5 }).signupParametersOverrides?.users).toBe(5);
        });

        it('starts the B2B audience tab with the trial maximum of users while the flag is on', () => {
            const b2bTab = (isPassB2BAutoTrialFlagEnabled: boolean) =>
                getConfiguration({ audience: Audience.B2C, isPassB2BAutoTrialFlagEnabled }).audiences?.find(
                    ({ value }) => value === Audience.B2B
                );
            // Pass Professional includes 1 user, the addons add the other 9
            expect(b2bTab(true)?.defaultAddons).toEqual({ [ADDON_NAMES.MEMBER_PASS_BUSINESS]: TRIAL_MAX_USERS - 1 });
            expect(b2bTab(false)).not.toHaveProperty('defaultAddons');
        });
    });

    it.each([undefined, PLANS.PASS_BASIC])(
        'defaults the B2B audience to Pass Professional (plan %p)',
        (preSelectedPlan) => {
            expect(getConfiguration({ preSelectedPlan, isPassB2BAutoTrialFlagEnabled: false }).defaults).toEqual({
                plan: PLANS.PASS_BUSINESS,
                cycle: CYCLE.YEARLY,
            });
        }
    );

    describe('Pass Basic default users, while the auto-trial is off', () => {
        it('starts the Pass Basic card at 10 users', () => {
            const passBasicCard = getConfiguration({ showPassBasic: true }).planCards[Audience.B2B].find(
                ({ plan }) => plan === PLANS.PASS_BASIC
            );
            // Pass Basic includes 1 user, the addons add the other 9
            expect(passBasicCard).toMatchObject({ addons: { [ADDON_NAMES.MEMBER_PASS_BASIC]: 9 } });
        });

        it('starts a plan=passbasic2026 link at 10 users', () => {
            expect(
                getConfiguration({ preSelectedPlan: PLANS.PASS_BASIC, isPassB2BAutoTrialFlagEnabled: false })
                    .signupParametersOverrides
            ).toEqual({ users: 10 });
        });

        it('keeps the users set by the link', () => {
            expect(
                getConfiguration({ preSelectedPlan: PLANS.PASS_BASIC, isPassB2BAutoTrialFlagEnabled: false, users: 5 })
                    .signupParametersOverrides
            ).toEqual({ users: 5 });
        });

        it.each([undefined, PLANS.PASS_PRO, PLANS.PASS_BUSINESS])(
            'leaves other plans alone (plan %p)',
            (preSelectedPlan) => {
                expect(
                    getConfiguration({ preSelectedPlan, isPassB2BAutoTrialFlagEnabled: false })
                        .signupParametersOverrides
                ).toBeUndefined();
            }
        );

        it('leaves the auto-trial in charge of plan=passbasic2026 while its flag is on', () => {
            expect(getConfiguration({ preSelectedPlan: PLANS.PASS_BASIC }).signupParametersOverrides).toEqual(
                autoTrial
            );
        });
    });

    describe('Pass Basic card', () => {
        const getB2BPlans = (url: string, toApp: APP_NAMES = APPS.PROTONPASS) => {
            const { showPassBasic } = getSignupParameters({
                toApp,
                visionarySignupEnabled: false,
                location: createLocation(url),
            });
            return getConfiguration({ isPassB2BAutoTrialFlagEnabled: false, showPassBasic }).planCards[
                Audience.B2B
            ].map(({ plan }) => plan);
        };

        it('is hidden from the B2B plan selector by default', () => {
            expect(getB2BPlans('/pass/signup/business')).not.toContain(PLANS.PASS_BASIC);
            expect(getB2BPlans('/pass/signup/business?showPassBasic=false')).not.toContain(PLANS.PASS_BASIC);
        });

        it('is shown when the link asks for it', () => {
            expect(getB2BPlans('/pass/signup/business?showPassBasic=true')).toEqual([
                PLANS.PASS_BASIC,
                PLANS.PASS_PRO,
                PLANS.PASS_BUSINESS,
                undefined,
            ]);
        });

        it('ignores the parameter outside Pass signups', () => {
            expect(getB2BPlans('/mail/signup/business?showPassBasic=true', APPS.PROTONMAIL)).not.toContain(
                PLANS.PASS_BASIC
            );
        });
    });

    describe('Pass B2B plan card features', () => {
        const renderCard = (plan: PLANS, showPassBasic: boolean) => {
            const card = getConfiguration({ isPassB2BAutoTrialFlagEnabled: false, showPassBasic }).planCards[
                Audience.B2B
            ].find((entry) => entry.plan === plan);
            render(<>{card?.subsection}</>);
        };

        it('lists the Pass Basic limits', () => {
            renderCard(PLANS.PASS_BASIC, true);

            expect(screen.getByText('Unlimited items')).toBeInTheDocument();
            expect(screen.getByText('Secure vault, item and link sharing')).toBeInTheDocument();
            expect(screen.getByText('Built-in 2FA authenticator')).toBeInTheDocument();
            expect(screen.getByText('1 device')).toBeInTheDocument();
            expect(screen.getByText('1 vault')).toBeInTheDocument();
            expect(screen.getByText('10 hide-my-email aliases')).toBeInTheDocument();
            expect(screen.getAllByRole('listitem')).toHaveLength(6);
        });

        it('lists only what Pass Essentials adds when the Pass Basic card is shown', () => {
            renderCard(PLANS.PASS_PRO, true);

            expect(screen.getByText('Everything from Pass Basic, plus...')).toBeInTheDocument();
            expect(screen.getByText('Unlimited devices')).toBeInTheDocument();
            expect(screen.getByText('Unlimited vaults')).toBeInTheDocument();
            expect(screen.getByText('Unlimited hide-my-email aliases')).toBeInTheDocument();
            expect(screen.getByText('Dark Web Monitoring')).toBeInTheDocument();
            expect(screen.getByText('Password health')).toBeInTheDocument();
            expect(screen.queryByText('Unlimited items')).not.toBeInTheDocument();
        });

        it('lists every Pass Essentials feature when the Pass Basic card is hidden', () => {
            renderCard(PLANS.PASS_PRO, false);

            expect(screen.queryByText(/Everything from/)).not.toBeInTheDocument();
            expect(screen.getByText('Unlimited items')).toBeInTheDocument();
            expect(screen.getByText('Built-in 2FA authenticator')).toBeInTheDocument();
            expect(screen.getByText('Unlimited devices')).toBeInTheDocument();
            expect(screen.getByText('Unlimited hide-my-email aliases')).toBeInTheDocument();
            expect(screen.getByText('Dark Web Monitoring')).toBeInTheDocument();
            expect(screen.getByText('Password health')).toBeInTheDocument();
        });
    });
});
