import { type ReactElement, type ReactNode, useState } from 'react';

import { c, msgid } from 'ttag';

import {
    type EditorAction,
    type EditorRow,
    type EditorSection,
    type ParkedActions,
    filterEditorSections,
    getEditorSectionCounts,
    isActionChecked,
    isRowChecked,
    isRowDisabled,
    setActionChecked,
    setRowChecked,
} from '@proton/account/organizationRoles/permissionEditor';
import type { SectionId } from '@proton/account/organizationRoles/permissionSections';
import { Checkbox } from '@proton/atoms/Checkbox/Checkbox';
import { Toggle } from '@proton/atoms/Toggle/Toggle';
import SearchInput from '@proton/components/components/input/SearchInput';
import Logo from '@proton/components/components/logo/Logo';
import { IcChevronDown } from '@proton/icons/icons/IcChevronDown';
import { IcCogWheel } from '@proton/icons/icons/IcCogWheel';
import { IcEye } from '@proton/icons/icons/IcEye';
import { APPS } from '@proton/shared/lib/constants';
import monitoringIcon from '@proton/styles/assets/img/admin-roles/monitoring.svg';
import userManagementIcon from '@proton/styles/assets/img/admin-roles/user-management.svg';
import clsx from '@proton/utils/clsx';

export interface PermissionsDraft {
    permissions: string[];
    parked: ParkedActions;
}

interface Props extends PermissionsDraft {
    sections: EditorSection[];
    readOnly: boolean;
    onChange: (draft: PermissionsDraft) => void;
}

const ImageIcon = ({ src }: { src: string }) => (
    <span className="inline-flex items-center justify-center shrink-0" style={{ width: 24, height: 24 }}>
        <img src={src} alt="" style={{ width: '80%', height: '80%' }} />
    </span>
);

const SectionIcon = ({ id }: { id: SectionId }) => {
    switch (id) {
        case 'user-management':
            return <ImageIcon src={userManagementIcon} />;
        case 'organization-settings':
            return <Logo appName={APPS.PROTONCONSOLE} variant="glyph-only" size={6} className="shrink-0" />;
        case 'monitoring':
            return <ImageIcon src={monitoringIcon} />;
        case 'vpn':
            return <Logo appName={APPS.PROTONVPN_SETTINGS} variant="glyph-only" size={6} className="shrink-0" />;
        case 'pass':
            return <Logo appName={APPS.PROTONPASS} variant="glyph-only" size={6} className="shrink-0" />;
        case 'mail':
            return <Logo appName={APPS.PROTONMAIL} variant="glyph-only" size={6} className="shrink-0" />;
        default:
            return <IcCogWheel size={6} className="shrink-0 color-primary" />;
    }
};

/** A count on a section header: blue when some are on, grey otherwise. */
const CountPill = ({
    icon,
    label,
    active,
    children,
}: {
    icon: ReactElement;
    label: string;
    active: boolean;
    children: ReactNode;
}) => (
    <span
        className="inline-flex flex-nowrap items-center gap-1 text-sm"
        style={{
            padding: '3px 8px',
            borderRadius: 'var(--border-radius-lg)',
            ...(active
                ? { color: 'var(--signal-info-contrast)', background: 'var(--signal-info)' }
                : { color: 'var(--text-disabled)', background: 'var(--background-weak)' }),
        }}
        title={label}
        aria-label={label}
    >
        {icon}
        {children}
    </span>
);

const SectionCounts = ({ section, selected }: { section: EditorSection; selected: Set<string> }) => {
    // Same strings, variable names included, as the Admin roles table, so they share one translation
    const { areas, actions: changes, totalActions: total } = getEditorSectionCounts(section, selected);
    return (
        <>
            <CountPill
                icon={<IcEye size={4} className="shrink-0" />}
                label={c('Info').ngettext(msgid`${areas} page access`, `${areas} page access`, areas)}
                active={areas > 0}
            >
                {areas}
            </CountPill>
            {total > 0 && (
                <CountPill
                    icon={<IcCogWheel size={4} className="shrink-0" />}
                    label={c('Info').ngettext(
                        msgid`${changes}/${total} permission`,
                        `${changes}/${total} permissions`,
                        total
                    )}
                    active={changes > 0}
                >
                    {changes}/{total}
                </CountPill>
            )}
        </>
    );
};

/** The first three actions share a line, the others get one each, as in the prototype. */
const getActionLines = (actions: EditorAction[]) =>
    [actions.slice(0, 3), ...actions.slice(3).map((action) => [action])].filter((line) => line.length > 0);

const PermissionRow = ({
    row,
    selected,
    readOnly,
    onToggleRow,
    onToggleAction,
}: {
    row: EditorRow;
    selected: Set<string>;
    readOnly: boolean;
    onToggleRow: (checked: boolean) => void;
    onToggleAction: (action: EditorAction, checked: boolean) => void;
}) => {
    const rowChecked = isRowChecked(row, selected);
    const rowDisabled = readOnly || isRowDisabled(row);
    const id = `admin-role-permission-${row.id}`;
    const labelID = `${id}-label`;
    const lines = getActionLines(row.actions);
    return (
        <fieldset
            aria-labelledby={labelID}
            className="m-0 px-0 py-1 border-none min-w-0 gap-4 items-start"
            style={{ display: 'grid', gridTemplateColumns: '23rem minmax(0, 1fr)' }}
        >
            <div className="flex flex-nowrap items-start gap-3">
                <Toggle
                    id={id}
                    checked={rowChecked}
                    disabled={rowDisabled}
                    onChange={({ target }) => onToggleRow(target.checked)}
                />
                <div>
                    <label
                        id={labelID}
                        htmlFor={id}
                        className={clsx('text-semibold block', rowDisabled && 'color-disabled')}
                    >
                        {row.label}
                    </label>
                    {row.description && (
                        <div className={clsx('text-sm', rowDisabled ? 'color-disabled' : 'color-weak')}>
                            {row.description}
                        </div>
                    )}
                </div>
            </div>
            <div className="flex flex-column gap-2">
                {lines.map((line, index) => (
                    <div
                        key={line[0].action}
                        className="flex flex-nowrap gap-4"
                        style={{
                            minHeight: 36,
                            alignItems: 'center',
                            ...(lines.length > 1 && index === lines.length - 1 ? { marginBlockEnd: -8 } : {}),
                        }}
                    >
                        {line.map((action) => {
                            // Actions wait for the area's switch, as in the prototype
                            const disabled = readOnly || action.disabled || !rowChecked;
                            return (
                                <div
                                    key={action.action}
                                    style={{ flex: line.length === 1 ? '0 1 auto' : '0 0 6.5rem' }}
                                >
                                    <Checkbox
                                        id={`${id}-${action.action}`}
                                        checked={isActionChecked(action, selected)}
                                        disabled={disabled}
                                        onChange={({ target }) => onToggleAction(action, target.checked)}
                                    >
                                        <span className={clsx(disabled && 'color-disabled')}>{action.label}</span>
                                    </Checkbox>
                                </div>
                            );
                        })}
                    </div>
                ))}
            </div>
        </fieldset>
    );
};

/** The permissions of a role, by section and area, with a search. */
const AdminRolePermissionsTab = ({ sections, permissions, parked, readOnly, onChange }: Props) => {
    const [search, setSearch] = useState('');
    const [openIDs, setOpenIDs] = useState<Set<string>>(new Set());
    // While searching, every matching section is open unless closed during this search
    const [closedWhileSearching, setClosedWhileSearching] = useState<Set<string>>(new Set());
    const selected = new Set(permissions);
    const isSearching = !!search.trim();
    const visibleSections = filterEditorSections(sections, search);

    const handleSearch = (value: string) => {
        setSearch(value);
        setClosedWhileSearching((ids) => (ids.size ? new Set() : ids));
    };

    const toggleSection = (id: string) => {
        const toggle = (ids: Set<string>) => {
            const next = new Set(ids);
            if (!next.delete(id)) {
                next.add(id);
            }
            return next;
        };
        if (isSearching) {
            setClosedWhileSearching(toggle);
        } else {
            setOpenIDs(toggle);
        }
    };

    return (
        <div>
            <div className="mb-4">
                <SearchInput
                    value={search}
                    onChange={handleSearch}
                    placeholder={c('Placeholder').t`Search permissions`}
                    aria-label={c('Placeholder').t`Search permissions`}
                />
            </div>
            {isSearching && visibleSections.length === 0 && (
                <p className="color-weak text-center py-6 m-0">{c('Info').t`No permissions found`}</p>
            )}
            {visibleSections.map((section) => {
                const isOpen = isSearching ? !closedWhileSearching.has(section.id) : openIDs.has(section.id);
                return (
                    <div key={section.id} className="border-bottom border-weak">
                        <button
                            type="button"
                            aria-expanded={isOpen}
                            className="flex flex-nowrap items-center w-full gap-2 text-left"
                            style={{
                                border: 0,
                                background: 'transparent',
                                font: 'inherit',
                                color: 'inherit',
                                padding: '1rem 0',
                                cursor: 'pointer',
                            }}
                            onClick={() => toggleSection(section.id)}
                        >
                            <SectionIcon id={section.id} />
                            <span className="text-bold text-lg">{section.title}</span>
                            <span className="flex-1" />
                            <span className="inline-flex flex-nowrap items-center gap-2">
                                <SectionCounts section={section} selected={selected} />
                                <IcChevronDown size={4} className={clsx('shrink-0', isOpen && 'rotateX-180')} />
                            </span>
                        </button>
                        {isOpen && (
                            <div className="flex flex-column gap-4 pb-4">
                                {section.rows.map((row) => (
                                    <PermissionRow
                                        key={row.id}
                                        row={row}
                                        selected={selected}
                                        readOnly={readOnly}
                                        onToggleRow={(checked) =>
                                            onChange(setRowChecked({ row, permissions, parked, checked }))
                                        }
                                        onToggleAction={(action, checked) =>
                                            onChange({
                                                permissions: setActionChecked({ row, action, permissions, checked }),
                                                parked,
                                            })
                                        }
                                    />
                                ))}
                            </div>
                        )}
                    </div>
                );
            })}
        </div>
    );
};

export default AdminRolePermissionsTab;
