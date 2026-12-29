import { resolve } from 'node:path';
import { RuleTester } from 'oxlint/plugins-dev';

import rule from './no-payment-id-literals.ts';
import { resolvePaymentIdModule } from './payment-ids.ts';

const workspace = resolve(import.meta.dirname, '../../../..');
const app = resolve(workspace, 'applications/account');
const signup = resolve(app, 'signup.tsx');
const constants = resolvePaymentIdModule(workspace);

const useEnum = (reference: string, id: string) => ({
    messageId: 'useEnum',
    data: { reference, id },
});

const mail = useEnum('PLANS.MAIL', 'mail2022');

new RuleTester().run('no-payment-id-literals', rule, {
    valid: [
        { filename: signup, code: 'export const signup = { [PLANS.MAIL]: PLANS.FREE };' },
        { filename: signup, code: "export const tier = 'free';" },
        { filename: signup, code: "export const unknown = 'prefix-mail2022';" },
        { filename: resolve(app, 'signup.test.ts'), code: "export const id = 'mail2022';" },
        { filename: resolve(app, 'fixtures/catalog.ts'), code: "export const id = 'mail2022';" },
        { filename: resolve(app, 'testing.ts'), code: "export const id = 'mail2022';" },
        { filename: resolve(workspace, 'applications/storybook/preview.ts'), code: "export const id = 'mail2022';" },
        { filename: constants, code: "export enum PLANS { MAIL = 'mail2022' }" },
    ],
    invalid: [
        {
            filename: signup,
            code: 'export const Signup = () => <div data-plan="mail2022" />;',
            errors: [mail],
        },
        {
            filename: signup,
            code: 'export const signup = { mail2022: `mail2022` };',
            errors: [mail, mail],
        },
        {
            filename: signup,
            code: 'export type Catalog = { mail2022: string };',
            errors: [mail],
        },
        {
            filename: signup,
            code: "export const addon = '1member-drivebiz2024';",
            errors: [useEnum('ADDON_NAMES.MEMBER_DRIVE_BUSINESS', '1member-drivebiz2024')],
        },
        {
            filename: constants,
            code: "export enum PLANS { MAIL = 'mail2022' }\nexport const defaultPlan = 'mail2022';",
            errors: [mail],
        },
    ],
});
