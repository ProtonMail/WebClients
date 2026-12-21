import type { PermissionCatalogEntry } from '@proton/shared/lib/interfaces/OrganizationRole';

import { isAssignableToCustomRole, isSensitivePermission } from './helpers';
import {
    SECTION_ORDER,
    type SectionId,
    getActionLabel,
    getArea,
    getAreaIndex,
    getSectionTitle,
    parsePermission,
    sortActions,
} from './permissionSections';

export interface EditorAction {
    action: string;
    label: string;
    /** What the checkbox grants: two permissions for an area that also has a deprecated alias */
    permissions: string[];
    /** The current user doesn't hold it, so they can't grant it */
    disabled: boolean;
}

export interface EditorRow {
    id: string;
    label: string;
    description: string;
    /** The area's `read`, ticked by the row checkbox. Without one, the row checkbox ticks all the actions. */
    read?: EditorAction;
    actions: EditorAction[];
}

export interface EditorSection {
    id: SectionId;
    title: string;
    rows: EditorRow[];
}

/** Areas whose actions were unticked with their row, restored when the row is ticked again */
export type ParkedActions = Record<string, string[]>;

const hasAny = (permissions: string[], selected: Set<string>) => permissions.some((p) => selected.has(p));

/**
 * The rows of the permission editor: every permission a custom role can hold, plus those the role already has (a
 * predefined role shown read-only), grouped by section and area. Permissions the current user doesn't hold are
 * disabled.
 */
export const getPermissionEditorSections = ({
    catalog,
    actorPermissions,
    rolePermissions,
}: {
    catalog: PermissionCatalogEntry[];
    actorPermissions: string[];
    rolePermissions: string[];
}): EditorSection[] => {
    const shown = new Set([
        ...catalog.filter(isAssignableToCustomRole).map(({ Permission }) => Permission),
        ...rolePermissions,
    ]);
    const actor = new Set(actorPermissions);

    const areas = new Map<string, { area: ReturnType<typeof getArea>; actions: Map<string, string[]> }>();
    for (const permission of shown) {
        const { area: areaKey, action } = parsePermission(permission);
        const area = getArea(areaKey);
        const entry = areas.get(area.id) ?? { area, actions: new Map<string, string[]>() };
        entry.actions.set(action, [...(entry.actions.get(action) ?? []), permission]);
        areas.set(area.id, entry);
    }

    const toEditorAction = (action: string, permissions: string[]): EditorAction => ({
        action,
        label: getActionLabel(action),
        permissions: permissions.sort(),
        disabled: !permissions.every((permission) => actor.has(permission)),
    });

    const rows = [...areas.values()]
        .sort((a, b) => getAreaIndex(a.area) - getAreaIndex(b.area) || a.area.id.localeCompare(b.area.id))
        .map(({ area, actions }) => {
            const read = actions.get('read');
            const otherActions = sortActions(
                [...actions.keys()].filter((action) => action !== 'read'),
                area.actionOrder
            );
            return {
                section: area.section,
                row: {
                    id: area.id,
                    label: area.getLabel(),
                    description: area.getDescription?.() ?? '',
                    read: read ? toEditorAction('read', read) : undefined,
                    actions: otherActions.map((action) => toEditorAction(action, actions.get(action) ?? [])),
                },
            };
        });

    return SECTION_ORDER.map((id) => ({
        id,
        title: getSectionTitle(id),
        rows: rows.filter(({ section }) => section === id).map(({ row }) => row),
    })).filter(({ rows }) => rows.length > 0);
};

/** The row checkbox can't be used: the current user can't grant its `read`, or any of its actions without one */
export const isRowDisabled = (row: EditorRow) =>
    row.read ? row.read.disabled : row.actions.every(({ disabled }) => disabled);

export const isActionChecked = (action: EditorAction, selected: Set<string>) => hasAny(action.permissions, selected);

export const isRowChecked = (row: EditorRow, selected: Set<string>) =>
    row.read ? isActionChecked(row.read, selected) : row.actions.some((action) => isActionChecked(action, selected));

const getRowPermissions = (row: EditorRow) => [
    ...(row.read?.permissions ?? []),
    ...row.actions.flatMap(({ permissions }) => permissions),
];

/**
 * Ticks or unticks a row. Unticking removes all its permissions and parks its actions; ticking adds its `read` and
 * restores the parked actions, or ticks every action the user may grant when the area has no `read`.
 */
export const setRowChecked = ({
    row,
    permissions,
    parked,
    checked,
}: {
    row: EditorRow;
    permissions: string[];
    parked: ParkedActions;
    checked: boolean;
}): { permissions: string[]; parked: ParkedActions } => {
    const { [row.id]: rowParked, ...otherParked } = parked;
    if (!checked) {
        const rowPermissions = new Set(getRowPermissions(row));
        const actionPermissions = new Set(row.actions.flatMap((action) => action.permissions));
        return {
            permissions: permissions.filter((permission) => !rowPermissions.has(permission)),
            parked: { ...otherParked, [row.id]: permissions.filter((permission) => actionPermissions.has(permission)) },
        };
    }
    const added = row.read
        ? [...row.read.permissions, ...(rowParked ?? [])]
        : (rowParked ?? row.actions.filter(({ disabled }) => !disabled).flatMap((action) => action.permissions));
    return { permissions: [...new Set([...permissions, ...added])], parked: otherParked };
};

/** Ticks or unticks an action. Ticking one also ticks the area's `read`, which every action needs. */
export const setActionChecked = ({
    row,
    action,
    permissions,
    checked,
}: {
    row: EditorRow;
    action: EditorAction;
    permissions: string[];
    checked: boolean;
}): string[] => {
    if (!checked) {
        return permissions.filter((permission) => !action.permissions.includes(permission));
    }
    return [...new Set([...permissions, ...(row.read?.permissions ?? []), ...action.permissions])];
};

/**
 * The counts on a section header: areas ticked, and actions ticked out of all those of the section. Actions the current
 * user can't grant count too, as in the Admin roles table, so a role shown read-only never holds more than the total.
 */
export const getEditorSectionCounts = (section: EditorSection, selected: Set<string>) => {
    const actions = section.rows.flatMap((row) => row.actions);
    return {
        areas: section.rows.filter((row) => isRowChecked(row, selected)).length,
        actions: actions.filter((action) => isActionChecked(action, selected)).length,
        totalActions: actions.length,
    };
};

/** The sections and rows whose name or description contains the search, ignoring case. */
export const filterEditorSections = (sections: EditorSection[], search: string): EditorSection[] => {
    const query = search.trim().toLowerCase();
    if (!query) {
        return sections;
    }
    return sections
        .map((section) => ({
            ...section,
            rows: section.rows.filter(
                ({ label, description }) =>
                    label.toLowerCase().includes(query) || description.toLowerCase().includes(query)
            ),
        }))
        .filter(({ rows }) => rows.length > 0);
};

/** Sensitive permissions (they need the organization key) in the draft that the saved role doesn't have. */
export const getAddedSensitivePermissions = ({
    saved,
    draft,
    catalog,
}: {
    saved: string[];
    draft: string[];
    catalog: PermissionCatalogEntry[];
}): string[] => {
    const savedSet = new Set(saved);
    const sensitive = new Set(catalog.filter(isSensitivePermission).map(({ Permission }) => Permission));
    return draft.filter((permission) => sensitive.has(permission) && !savedSet.has(permission));
};
