import { useCallback, useState } from 'react';

import { c, msgid } from 'ttag';

import { useOrganizationRoleDetails } from '@proton/account/organizationRoleDetails/hooks';
import { getTranslatedRoleName } from '@proton/account/organizationRoles/helpers';
import { getPermissionCounts, getPermissionTotal } from '@proton/account/organizationRoles/permissionSections';
import { usePermissionCatalog } from '@proton/account/permissionCatalog/hooks';
import { Button } from '@proton/atoms/Button/Button';
import { Loader } from '@proton/atoms/Loader/Loader';
import { useModalStateObject } from '@proton/components/components/modalTwo/useModalState';
import Pagination from '@proton/components/components/pagination/Pagination';
import usePagination from '@proton/components/components/pagination/usePagination';
import Table from '@proton/components/components/table/Table';
import TableBody from '@proton/components/components/table/TableBody';
import TableCell from '@proton/components/components/table/TableCell';
import TableHeader from '@proton/components/components/table/TableHeader';
import TableHeaderCell from '@proton/components/components/table/TableHeaderCell';
import TableRow from '@proton/components/components/table/TableRow';
import SettingsPageTitle from '@proton/components/containers/account/SettingsPageTitle';
import SettingsParagraph from '@proton/components/containers/account/SettingsParagraph';
import SettingsSectionWide from '@proton/components/containers/account/SettingsSectionWide';
import { IcCogWheel } from '@proton/icons/icons/IcCogWheel';
import { IcEye } from '@proton/icons/icons/IcEye';
import { IcLock } from '@proton/icons/icons/IcLock';
import { IcUserFilled } from '@proton/icons/icons/IcUserFilled';
import { IcUsersFilled } from '@proton/icons/icons/IcUsersFilled';
import { type OrganizationRoleDetail, ROLE_SOURCE, ROLE_TYPE } from '@proton/shared/lib/interfaces/OrganizationRole';

import AdminRoleActions from './AdminRoleActions';
import AdminRoleModal from './AdminRoleModal';
import CountDropdown from './CountDropdown';
import DeleteAdminRoleModal from './DeleteAdminRoleModal';
import PermissionsList from './PermissionsList';
import RoleHoldersList from './RoleHoldersList';
import { getGroupCount, getUserCount } from './helpers';
import useAdminRoleActions from './useAdminRoleActions';

const PAGE_SIZE = 10;

const iconClassName = 'shrink-0 color-weak';

const PermissionCounts = ({ permissions, total }: { permissions: string[]; total: number | undefined }) => {
    const { areas, changes } = getPermissionCounts(permissions);
    const renderList = () => <PermissionsList permissions={permissions} />;
    return (
        <div className="flex flex-nowrap items-center gap-4">
            <CountDropdown
                icon={<IcEye className={iconClassName} />}
                text={`${areas}`}
                label={c('Info').ngettext(msgid`${areas} page access`, `${areas} page access`, areas)}
                disabled={areas === 0}
            >
                {renderList}
            </CountDropdown>
            <CountDropdown
                icon={<IcCogWheel className={iconClassName} />}
                text={total === undefined ? `${changes}` : `${changes}/${total}`}
                label={
                    total === undefined
                        ? c('Info').ngettext(msgid`${changes} permission`, `${changes} permissions`, changes)
                        : c('Info').ngettext(
                              msgid`${changes}/${total} permission`,
                              `${changes}/${total} permissions`,
                              total
                          )
                }
                disabled={changes === 0}
            >
                {renderList}
            </CountDropdown>
        </div>
    );
};

const AssignedTo = ({
    detail: { Role, AssignmentUserCount: users, AssignmentGroupCount: groups },
}: {
    detail: OrganizationRoleDetail;
}) => {
    if (users === 0 && groups === 0) {
        return null;
    }
    const usersText = getUserCount(users);
    const groupsText = getGroupCount(groups);
    return (
        <div className="flex flex-nowrap items-center gap-4">
            {users > 0 && (
                <CountDropdown icon={<IcUserFilled className={iconClassName} />} text={usersText} label={usersText}>
                    {() => <RoleHoldersList roleID={Role.OrganizationRoleID} source={ROLE_SOURCE.USER} />}
                </CountDropdown>
            )}
            {groups > 0 && (
                <CountDropdown icon={<IcUsersFilled className={iconClassName} />} text={groupsText} label={groupsText}>
                    {() => <RoleHoldersList roleID={Role.OrganizationRoleID} source={ROLE_SOURCE.GROUP} />}
                </CountDropdown>
            )}
        </div>
    );
};

const AdminRolesSection = () => {
    const [roleDetails, loading] = useOrganizationRoleDetails();
    const [catalog] = usePermissionCatalog();
    // An empty catalog (still loading, or an environment without it) means the total is unknown
    const total = catalog?.length ? getPermissionTotal(catalog) : undefined;
    const allRoles = roleDetails ?? [];
    const { page, list, onNext, onPrevious, onSelect } = usePagination(allRoles, 1, PAGE_SIZE);
    const { canCreate, getActions, duplicateRole, deleteRole } = useAdminRoleActions();
    const roleModal = useModalStateObject();
    const { openModal: openRoleModal } = roleModal;
    // undefined when creating a role
    const [roleToOpen, setRoleToOpen] = useState<OrganizationRoleDetail>();
    const handleOpen = useCallback(
        (detail?: OrganizationRoleDetail) => {
            setRoleToOpen(detail);
            openRoleModal(true);
        },
        [openRoleModal]
    );
    const deleteModal = useModalStateObject();
    const { openModal: openDeleteModal } = deleteModal;
    const [roleToDelete, setRoleToDelete] = useState<OrganizationRoleDetail>();
    const handleDelete = useCallback(
        (detail: OrganizationRoleDetail) => {
            setRoleToDelete(detail);
            openDeleteModal(true);
        },
        [openDeleteModal]
    );

    if (loading) {
        return <Loader />;
    }

    return (
        <SettingsSectionWide>
            <SettingsPageTitle className="mt-14 mb-2">{c('Title').t`Admin roles`}</SettingsPageTitle>
            <SettingsParagraph large className="mb-8">
                {c('Info')
                    .t`An admin role is a group of admin permissions that you can assign to the members of your organization.`}
            </SettingsParagraph>
            {canCreate && (
                <div className="flex justify-end mb-4">
                    <Button color="norm" onClick={() => handleOpen()}>{c('Action').t`Add admin role`}</Button>
                </div>
            )}
            <Table borderWeak responsive="cards">
                <TableHeader>
                    <tr className="bg-weak">
                        <TableHeaderCell>{c('Header').t`Role`}</TableHeaderCell>
                        <TableHeaderCell className="w-custom" style={{ '--w-custom': '10rem' }}>
                            {c('Header').t`Permissions`}
                        </TableHeaderCell>
                        <TableHeaderCell className="w-custom" style={{ '--w-custom': '14rem' }}>
                            {c('Header').t`Assigned to`}
                        </TableHeaderCell>
                        <TableHeaderCell className="w-custom" style={{ '--w-custom': '3rem' }}>
                            <span className="sr-only">{c('Header').t`Actions`}</span>
                        </TableHeaderCell>
                    </tr>
                </TableHeader>
                <TableBody>
                    {list.map((detail) => {
                        const { Role } = detail;
                        const roleName = getTranslatedRoleName(Role);
                        return (
                            <TableRow key={Role.OrganizationRoleID}>
                                <TableCell label={c('Header').t`Role`}>
                                    <div className="flex flex-nowrap items-center gap-1">
                                        <button
                                            type="button"
                                            className="text-semibold text-ellipsis color-norm text-underline text-left"
                                            style={{ border: 0, background: 'transparent', padding: 0 }}
                                            title={roleName}
                                            onClick={() => handleOpen(detail)}
                                        >
                                            {roleName}
                                        </button>
                                        {Role.Type === ROLE_TYPE.PREDEFINED && (
                                            <IcLock
                                                className="shrink-0 color-weak"
                                                alt={c('Info').t`This role can't be edited`}
                                            />
                                        )}
                                    </div>
                                    {Role.Description && (
                                        <div className="text-sm color-weak text-ellipsis" title={Role.Description}>
                                            {Role.Description}
                                        </div>
                                    )}
                                </TableCell>
                                <TableCell label={c('Header').t`Permissions`}>
                                    <PermissionCounts permissions={detail.Permissions} total={total} />
                                </TableCell>
                                <TableCell label={c('Header').t`Assigned to`}>
                                    <AssignedTo detail={detail} />
                                </TableCell>
                                <TableCell className="text-right">
                                    <AdminRoleActions
                                        detail={detail}
                                        actions={getActions(detail)}
                                        onEdit={handleOpen}
                                        onDuplicate={duplicateRole}
                                        onDelete={handleDelete}
                                    />
                                </TableCell>
                            </TableRow>
                        );
                    })}
                </TableBody>
            </Table>
            {allRoles.length > PAGE_SIZE && (
                <div className="flex justify-center mt-4">
                    <Pagination
                        total={allRoles.length}
                        limit={PAGE_SIZE}
                        page={page}
                        onNext={onNext}
                        onPrevious={onPrevious}
                        onSelect={onSelect}
                    />
                </div>
            )}
            {roleModal.render && (
                <AdminRoleModal
                    detail={roleToOpen}
                    canEdit={roleToOpen ? getActions(roleToOpen).canEdit : canCreate}
                    {...roleModal.modalProps}
                />
            )}
            {deleteModal.render && roleToDelete && (
                <DeleteAdminRoleModal
                    detail={roleToDelete}
                    onDelete={() => deleteRole(roleToDelete)}
                    {...deleteModal.modalProps}
                />
            )}
        </SettingsSectionWide>
    );
};

export default AdminRolesSection;
