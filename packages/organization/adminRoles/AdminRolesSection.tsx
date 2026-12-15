import { c, msgid } from 'ttag';

import { duplicateOrganizationRole } from '@proton/account/organizationRoleDetails/actions';
import { useOrganizationRoleDetails } from '@proton/account/organizationRoleDetails/hooks';
import { canDuplicateRole, getTranslatedRoleName } from '@proton/account/organizationRoles/helpers';
import { getPermissionCounts, getPermissionTotal } from '@proton/account/organizationRoles/permissionSections';
import { usePermissionCatalog } from '@proton/account/permissionCatalog/hooks';
import { AdminRolesUIState, useAdminRolesUI, useUserPermissions } from '@proton/account/userPermissions/hooks';
import { useNotifications } from '@proton/app-context/useNotifications';
import { Loader } from '@proton/atoms/Loader/Loader';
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
import useErrorHandler from '@proton/components/hooks/useErrorHandler';
import { IcCogWheel } from '@proton/icons/icons/IcCogWheel';
import { IcEye } from '@proton/icons/icons/IcEye';
import { IcLock } from '@proton/icons/icons/IcLock';
import { IcUserFilled } from '@proton/icons/icons/IcUserFilled';
import { IcUsersFilled } from '@proton/icons/icons/IcUsersFilled';
import { useDispatch } from '@proton/redux-shared-store/sharedProvider';
import { type OrganizationRoleDetail, ROLE_SOURCE, ROLE_TYPE } from '@proton/shared/lib/interfaces/OrganizationRole';

import AdminRoleActions from './AdminRoleActions';
import CountDropdown from './CountDropdown';
import PermissionsList from './PermissionsList';
import RoleHoldersList from './RoleHoldersList';

const PAGE_SIZE = 10;

const getBoldName = (name: string) => (
    <strong key="role-name" className="text-break">
        {name}
    </strong>
);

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

// Same strings, variable names included, as the existing ones in the `Info` context, so they share one translation
const getUserCount = (count: number) => c('Info').ngettext(msgid`${count} user`, `${count} users`, count);
const getGroupCount = (count: number) => c('Info').ngettext(msgid`${count} group`, `${count} groups`, count);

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
    const [{ Permissions: actorPermissions }] = useUserPermissions();
    const [adminRolesUIState] = useAdminRolesUI();
    const dispatch = useDispatch();
    const { createNotification } = useNotifications();
    const handleError = useErrorHandler();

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
                        const actionContext = {
                            rolePermissions: detail.Permissions,
                            actorPermissions,
                            isAdminRolesEnabled: adminRolesUIState === AdminRolesUIState.Enabled,
                        };
                        // The copy only keeps the permissions a custom role can hold, which needs a loaded catalog
                        const handleDuplicate =
                            catalog?.length && canDuplicateRole(actionContext)
                                ? async () => {
                                      try {
                                          const name = await dispatch(duplicateOrganizationRole({ detail, catalog }));
                                          const roleName = getBoldName(name);
                                          createNotification({
                                              text: <span>{c('Success').jt`${roleName} created`}</span>,
                                          });
                                      } catch (error) {
                                          handleError(error);
                                      }
                                  }
                                : undefined;
                        return (
                            <TableRow key={Role.OrganizationRoleID}>
                                <TableCell label={c('Header').t`Role`}>
                                    <div className="flex flex-nowrap items-center gap-1">
                                        <span className="text-semibold text-ellipsis" title={roleName}>
                                            {roleName}
                                        </span>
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
                                    <AdminRoleActions onDuplicate={handleDuplicate} />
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
        </SettingsSectionWide>
    );
};

export default AdminRolesSection;
