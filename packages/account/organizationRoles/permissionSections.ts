import { c } from 'ttag';

import { PASS_APP_NAME, PASS_SHORT_APP_NAME, VPN_SHORT_APP_NAME } from '@proton/shared/lib/constants';
import type { PermissionCatalogEntry } from '@proton/shared/lib/interfaces/OrganizationRole';

// The backend only knows permission strings (`<product>.<area>.<action>`). Their names and grouping live here,
// following the admin roles prototype.

type SectionId = 'user-management' | 'vpn' | 'pass' | 'mail' | 'monitoring' | 'organization-settings' | 'other';

const SECTION_ORDER: SectionId[] = [
    'user-management',
    'vpn',
    'pass',
    'mail',
    'monitoring',
    'organization-settings',
    'other',
];

const getSectionTitle = (section: SectionId) => {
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

interface Area {
    id: string;
    section: SectionId;
    getLabel: () => string;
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
        actionOrder: ['read', 'update', 'create', 'delete', 'approve_password_reset', 'suspend_resume', 'impersonate'],
    },
    'account.user_key': { id: 'user-keys', section: 'user-management', getLabel: () => c('Permission').t`User keys` },
    'account.group': { id: 'groups', section: 'user-management', getLabel: () => c('Permission').t`Groups` },
    'account.role': { id: 'admin-roles', section: 'user-management', getLabel: () => c('Permission').t`Admin roles` },
    'account.service_account': {
        id: 'service-accounts',
        section: 'user-management',
        getLabel: () => c('Permission').t`Service accounts`,
    },
    'account.organization_identity': {
        id: 'organization-identity',
        section: 'organization-settings',
        getLabel: () => c('Permission').t`Customization`,
    },
    'account.organization_key': {
        id: 'organization-key',
        section: 'organization-settings',
        getLabel: () => c('Permission').t`Organization key`,
    },
    'account.domain': {
        id: 'domain-names',
        section: 'organization-settings',
        getLabel: () => c('Permission').t`Domain names`,
    },
    'account.security_policy': {
        id: 'security-policies',
        section: 'organization-settings',
        getLabel: () => c('Permission').t`Security policies`,
    },
    'account.access_control': {
        id: 'access-control',
        section: 'organization-settings',
        getLabel: () => c('Permission').t`Access control`,
    },
    'account.sso_config': {
        id: 'saml',
        section: 'organization-settings',
        getLabel: () => c('Permission').t`SAML configuration`,
    },
    'account.scim': {
        id: 'scim',
        section: 'organization-settings',
        getLabel: () => c('Permission').t`SCIM configuration`,
    },
    'account.data_retention': {
        id: 'data-retention',
        section: 'mail',
        getLabel: () => c('Permission').t`Data retention`,
    },
    'vpn.gateway': { id: 'gateways', section: 'vpn', getLabel: () => c('Permission').t`Gateways` },
    'vpn.shared_server': { id: 'shared-servers', section: 'vpn', getLabel: () => c('Permission').t`Shared servers` },
    'pass.policy': {
        id: 'pass-policies',
        section: 'pass',
        getLabel: () => c('Permission').t`${PASS_SHORT_APP_NAME} policies permissions`,
    },
    'pass.password_rule': {
        id: 'password-generation-rule',
        section: 'pass',
        getLabel: () => c('Permission').t`Password generation rule`,
    },
    'pass.pause_list': { id: 'pause-list', section: 'pass', getLabel: () => c('Permission').t`Pause list` },
    'pass.report': { id: 'pass-reports', section: 'pass', getLabel: () => c('Permission').t`Reports` },
    'pass.vault_ownership': {
        id: 'vault-ownership',
        section: 'pass',
        getLabel: () => c('Permission').t`Vault ownership`,
    },
    'account.activity_log': {
        id: 'activity-log-account',
        section: 'monitoring',
        getLabel: () => c('Permission').t`Activity monitor - Account`,
    },
    'vpn.activity_log': {
        id: 'activity-log-vpn',
        section: 'monitoring',
        getLabel: () => c('Permission').t`Activity monitor - ${VPN_SHORT_APP_NAME} Gateways`,
    },
    'pass.activity_log': {
        id: 'activity-log-pass',
        section: 'monitoring',
        getLabel: () => c('Permission').t`Activity monitor - ${PASS_APP_NAME}`,
    },
};

// Other actions come after these, alphabetically
const ACTION_ORDER = ['read', 'update', 'create', 'delete'];

const sortActions = (actions: string[], order = ACTION_ORDER) => {
    const getIndex = (action: string) => {
        const index = order.indexOf(action);
        return index === -1 ? order.length : index;
    };
    return actions.sort((a, b) => getIndex(a) - getIndex(b) || a.localeCompare(b));
};

const getActionLabel = (action: string) => {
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

const parsePermission = (permission: string) => {
    const lastDot = permission.lastIndexOf('.');
    return { area: permission.slice(0, lastDot), action: permission.slice(lastDot + 1) };
};

const getArea = (area: string): Area => {
    const key = DEPRECATED_AREA_ALIASES[area] ?? area;
    return AREAS[key] ?? { id: key, section: 'other', getLabel: () => key };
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
