import type { OrganizationSettingsGetResponse, OrganizationUpdatePasswordPolicyInput } from '../api/pass';
import type { MaybeNull } from '../utils';

export type OrganizationSettings = Omit<OrganizationSettingsGetResponse, 'PasswordPolicy'> & {
    PasswordPolicy: MaybeNull<OrganizationUpdatePasswordPolicyInput>;
};

/** Branding settings pulled from the core organization settings endpoint.
 * Mirrors what Mail, Calendar and Drive display in their sidebar. */
export type OrganizationBranding = {
    /** Organization logo as a data URL. `null` when the organization
     * has no logo, or when the logo could not be resolved. */
    logo: MaybeNull<string>;
    /** Whether the organization name should be shown next to the logo. */
    showName: boolean;
};
