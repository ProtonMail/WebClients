import { c } from 'ttag';

import { PASS_APP_NAME, PASS_SHORT_APP_NAME, VPN_SHORT_APP_NAME } from '@proton/shared/lib/constants';
import type { PermissionCatalogEntry } from '@proton/shared/lib/interfaces/OrganizationRole';

// The backend only knows permission strings (`<product>.<area>.<action>`). Their names and grouping live here,
// following the admin roles prototype.

export type SectionId = 'user-management' | 'vpn' | 'pass' | 'mail' | 'monitoring' | 'organization-settings' | 'other';

export const SECTION_ORDER: SectionId[] = [
    'user-management',
    'vpn',
    'pass',
    'mail',
    'monitoring',
    'organization-settings',
    'other',
];

export const getSectionTitle = (section: SectionId) => {
    switch (section) {
        case 'user-management':
            return c('Permission section').t`User management`;
        case 'organization-settings':
            return c('Permission section').t`Organization settings`;
        case 'mail':
            return c('Permission section').t`Mail`;
        case 'vpn':
            return VPN_SHORT_APP_NAME;
        case 'pass':
            return PASS_SHORT_APP_NAME;
        case 'monitoring':
            return c('Permission section').t`Monitoring`;
        default:
            return c('Permission section').t`Other`;
    }
};

export interface Area {
    id: string;
    section: SectionId;
    getLabel: () => string;
    getDescription?: () => string;
    /** Actions listed first, in this order, instead of the default `ACTION_ORDER` */
    actionOrder?: string[];
}

// Deprecated on the backend: wrongly added under `account.`, the same as their `vpn.` permissions. Delete when the
// backend drops them.
const DEPRECATED_AREA_ALIASES: Record<string, string> = {
    'account.gateway': 'vpn.gateway',
    'account.shared_server': 'vpn.shared_server',
};

const AREAS: Record<string, Area> = {
    'account.user': {
        id: 'users',
        section: 'user-management',
        getLabel: () => c('Permission').t`Users`,
        getDescription: () => c('Permission description').t`Manage users of your organization`,
        actionOrder: ['read', 'update', 'create', 'delete', 'approve_password_reset', 'suspend_resume', 'impersonate'],
    },
    'account.user_key': {
        id: 'user-keys',
        section: 'user-management',
        getLabel: () => c('Permission').t`User keys`,
        getDescription: () => c('Permission description').t`Update the encryption keys of users`,
    },
    'account.group': {
        id: 'groups',
        section: 'user-management',
        getLabel: () => c('Permission').t`Groups`,
        getDescription: () => c('Permission description').t`Manage groups of your organization`,
    },
    'account.role': {
        id: 'admin-roles',
        section: 'user-management',
        getLabel: () => c('Permission').t`Admin roles`,
        getDescription: () => c('Permission description').t`Create, edit and assign admin roles`,
    },
    'account.service_account': {
        id: 'service-accounts',
        section: 'user-management',
        getLabel: () => c('Permission').t`Service accounts`,
        getDescription: () => c('Permission description').t`Manage service accounts and their access`,
    },
    'account.auth_device': {
        id: 'devices',
        section: 'user-management',
        getLabel: () => c('Permission').t`Devices`,
        getDescription: () => c('Permission description').t`See and remove the devices users sign in with`,
    },
    'account.organization_identity': {
        id: 'organization-identity',
        section: 'organization-settings',
        getLabel: () => c('Permission').t`Customization`,
        getDescription: () => c('Permission description').t`Set your organization's name, logo and branding`,
    },
    'account.organization_key': {
        id: 'organization-key',
        section: 'organization-settings',
        getLabel: () => c('Permission').t`Organization key`,
        getDescription: () => c('Permission description').t`Manage the key that protects your organization's data`,
    },
    'account.domain': {
        id: 'domain-names',
        section: 'organization-settings',
        getLabel: () => c('Permission').t`Domain names`,
        getDescription: () => c('Permission description').t`Add and verify domains, set a catch-all address`,
    },
    'account.security_policy': {
        id: 'security-policies',
        section: 'organization-settings',
        getLabel: () => c('Permission').t`Security policies`,
        getDescription: () => c('Permission description').t`Set password rules and two-factor requirements`,
    },
    'account.access_control': {
        id: 'access-control',
        section: 'organization-settings',
        getLabel: () => c('Permission').t`Access control`,
        getDescription: () => c('Permission description').t`Choose which apps and features can be used`,
    },
    'account.sso_config': {
        id: 'saml',
        section: 'organization-settings',
        getLabel: () => c('Permission').t`SAML configuration`,
        getDescription: () => c('Permission description').t`Set up single sign-on with your identity provider`,
    },
    'account.scim': {
        id: 'scim',
        section: 'organization-settings',
        getLabel: () => c('Permission').t`SCIM configuration`,
        getDescription: () => c('Permission description').t`Sync users from your identity provider automatically`,
    },
    'account.data_retention': {
        id: 'data-retention',
        section: 'mail',
        getLabel: () => c('Permission').t`Data retention`,
        getDescription: () => c('Permission description').t`Control how long your organization's emails are kept`,
    },
    'mail.organization_filter': {
        id: 'organization-filters',
        section: 'mail',
        getLabel: () => c('Permission').t`Organization filters`,
        getDescription: () => c('Permission description').t`Manage spam, block and allow lists for all members`,
    },
    'vpn.gateway': {
        id: 'gateways',
        section: 'vpn',
        getLabel: () => c('Permission').t`Gateways`,
        getDescription: () =>
            c('Permission description').t`Set up ${VPN_SHORT_APP_NAME} gateways, add servers and assign users`,
    },
    'vpn.shared_server': {
        id: 'shared-servers',
        section: 'vpn',
        getLabel: () => c('Permission').t`Shared servers`,
        getDescription: () =>
            c('Permission description').t`Manage shared ${VPN_SHORT_APP_NAME} servers and who can use them`,
    },
    'pass.policy': {
        id: 'pass-policies',
        section: 'pass',
        getLabel: () => c('Permission').t`${PASS_SHORT_APP_NAME} policies permissions`,
        getDescription: () => c('Permission description').t`Set rules for vault creation, locking and sharing`,
    },
    'pass.password_rule': {
        id: 'password-generation-rule',
        section: 'pass',
        getLabel: () => c('Permission').t`Password generation rule`,
        getDescription: () => c('Permission description').t`Set the rules for passwords generated by members`,
    },
    'pass.pause_list': {
        id: 'pause-list',
        section: 'pass',
        getLabel: () => c('Permission').t`Pause list`,
        getDescription: () =>
            c('Permission description').t`Manage sites where ${PASS_SHORT_APP_NAME} autofill is paused`,
    },
    'pass.report': {
        id: 'pass-reports',
        section: 'pass',
        getLabel: () => c('Permission').t`Reports`,
        getDescription: () => c('Permission description').t`See the password health and ${PASS_SHORT_APP_NAME} usage`,
    },
    'pass.vault_ownership': {
        id: 'vault-ownership',
        section: 'pass',
        getLabel: () => c('Permission').t`Vault ownership`,
        getDescription: () => c('Permission description').t`Manage who owns your organization's vaults`,
    },
    'account.activity_log': {
        id: 'activity-log-account',
        section: 'monitoring',
        getLabel: () => c('Permission').t`Activity monitor - Account`,
        getDescription: () => c('Permission description').t`See who signed in to your accounts and when`,
    },
    'vpn.activity_log': {
        id: 'activity-log-vpn',
        section: 'monitoring',
        getLabel: () => c('Permission').t`Activity monitor - ${VPN_SHORT_APP_NAME} Gateways`,
        getDescription: () =>
            c('Permission description').t`See connections and changes on your ${VPN_SHORT_APP_NAME} gateways`,
    },
    'pass.activity_log': {
        id: 'activity-log-pass',
        section: 'monitoring',
        getLabel: () => c('Permission').t`Activity monitor - ${PASS_APP_NAME}`,
        getDescription: () => c('Permission description').t`See how your team uses ${PASS_SHORT_APP_NAME}`,
    },
};

// Other actions come after these, alphabetically
const ACTION_ORDER = ['read', 'update', 'create', 'delete'];

export const sortActions = (actions: string[], order = ACTION_ORDER) => {
    const getIndex = (action: string) => {
        const index = order.indexOf(action);
        return index === -1 ? order.length : index;
    };
    return actions.sort((a, b) => getIndex(a) - getIndex(b) || a.localeCompare(b));
};

export const getActionLabel = (action: string) => {
    switch (action) {
        case 'read':
            return c('Permission action').t`read`;
        case 'update':
            return c('Permission action').t`update`;
        case 'create':
            return c('Permission action').t`create`;
        case 'delete':
            return c('Permission action').t`delete`;
        case 'export':
            return c('Permission action').t`export`;
        case 'assign':
            return c('Permission action').t`assign`;
        case 'impersonate':
            return c('Permission action').t`impersonation`;
        case 'approve_password_reset':
            return c('Permission action').t`can approve password reset`;
        case 'suspend_resume':
            return c('Permission action').t`enable or disable accounts`;
        default:
            return action.replaceAll('_', ' ');
    }
};

export const parsePermission = (permission: string) => {
    const lastDot = permission.lastIndexOf('.');
    return { area: permission.slice(0, lastDot), action: permission.slice(lastDot + 1) };
};

export const getArea = (area: string): Area => {
    const key = DEPRECATED_AREA_ALIASES[area] ?? area;
    return AREAS[key] ?? { id: key, section: 'other', getLabel: () => key };
};

const AREA_IDS = Object.values(AREAS).map(({ id }) => id);

/** The position of an area in the list above, unknown areas last. */
export const getAreaIndex = (area: Area) => {
    const index = AREA_IDS.indexOf(area.id);
    return index === -1 ? AREA_IDS.length : index;
};

export interface PermissionRow {
    id: string;
    label: string;
    actions: string[];
}

export interface PermissionSection {
    id: SectionId;
    title: string;
    rows: PermissionRow[];
}

/** The permissions of a role, grouped by section and area, with translated names. */
export const getPermissionSections = (permissions: string[]): PermissionSection[] => {
    const actionsByArea = new Map<string, { area: Area; actions: Set<string> }>();
    for (const permission of permissions) {
        const { area: areaKey, action } = parsePermission(permission);
        const area = getArea(areaKey);
        const entry = actionsByArea.get(area.id) ?? { area, actions: new Set<string>() };
        entry.actions.add(action);
        actionsByArea.set(area.id, entry);
    }

    return SECTION_ORDER.map((sectionId) => ({
        id: sectionId,
        title: getSectionTitle(sectionId),
        rows: [...actionsByArea.values()]
            .filter(({ area }) => area.section === sectionId)
            .map(({ area, actions }) => ({
                id: area.id,
                label: area.getLabel(),
                actions: sortActions([...actions], area.actionOrder).map(getActionLabel),
            })),
    })).filter((section) => section.rows.length > 0);
};

/**
 * How many areas (pages) the permissions give access to, and how many actions on them change things (not `read`).
 * A deprecated permission and the one it duplicates, like `account.gateway.update` and `vpn.gateway.update`, count once.
 */
export const getPermissionCounts = (permissions: string[]) => {
    const areas = new Set<string>();
    const changes = new Set<string>();
    for (const permission of permissions) {
        const { area, action } = parsePermission(permission);
        const areaId = getArea(area).id;
        areas.add(areaId);
        if (action !== 'read') {
            changes.add(`${areaId}.${action}`);
        }
    }
    return { areas: areas.size, changes: changes.size };
};

/**
 * Every permission of the catalog that changes things, counted like `getPermissionCounts`. The same total for every
 * role: a custom role simply can never hold the ones reserved to predefined roles.
 */
export const getPermissionTotal = (catalog: PermissionCatalogEntry[]) =>
    getPermissionCounts(catalog.map((entry) => entry.Permission)).changes;
