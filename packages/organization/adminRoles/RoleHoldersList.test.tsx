import { render, screen } from '@testing-library/react';

import { getOrganizationRoleHolders } from '@proton/shared/lib/api/organizationRoles';
import { ROLE_SOURCE, type RoleHolder } from '@proton/shared/lib/interfaces/OrganizationRole';

import RoleHoldersList from './RoleHoldersList';
import { ROLE_HOLDERS_PAGE_SIZE } from './helpers';

const mockApi = vi.fn();
vi.mock('@proton/app-context/useApi', () => ({ useApi: () => mockApi }));
vi.mock('@proton/components/hooks/useErrorHandler', () => ({ __esModule: true, default: () => vi.fn() }));

const holders: RoleHolder[] = [
    {
        Source: ROLE_SOURCE.USER,
        SourceID: 'user-1',
        SourceDisplayName: 'Aaron Johnson',
        SourceEmail: 'aaron@example.com',
        SourceGroupMemberCount: null,
    },
    {
        Source: ROLE_SOURCE.GROUP,
        SourceID: 'group-1',
        SourceDisplayName: 'IT team',
        SourceEmail: null,
        SourceGroupMemberCount: 3,
    },
];

describe('RoleHoldersList', () => {
    beforeEach(() => {
        mockApi.mockReset();
        mockApi.mockResolvedValue({ RoleHolders: holders, Total: holders.length });
    });

    it('lists the users holding the role', async () => {
        render(<RoleHoldersList roleID="helpdesk" source={ROLE_SOURCE.USER} />);

        expect(await screen.findByText('Aaron Johnson')).toBeInTheDocument();
        expect(screen.queryByText('IT team')).not.toBeInTheDocument();
        expect(mockApi).toHaveBeenCalledWith(
            getOrganizationRoleHolders('helpdesk', { Page: 0, PageSize: ROLE_HOLDERS_PAGE_SIZE })
        );
    });

    it('lists the groups holding the role with their member count', async () => {
        render(<RoleHoldersList roleID="helpdesk" source={ROLE_SOURCE.GROUP} />);

        expect(await screen.findByText('IT team')).toBeInTheDocument();
        expect(screen.getByText('(3 members)')).toBeInTheDocument();
        expect(screen.queryByText('Aaron Johnson')).not.toBeInTheDocument();
    });
});
