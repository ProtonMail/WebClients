import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import {
    createCustomOrganizationRole,
    updateCustomOrganizationRole,
} from '@proton/account/organizationRoleDetails/actions';
import { useNotifications } from '@proton/app-context/useNotifications';
import { useDispatch } from '@proton/redux-shared-store/sharedProvider';
import {
    type OrganizationRoleDetail,
    PREDEFINED_ROLE_NAME,
    ROLE_TYPE,
} from '@proton/shared/lib/interfaces/OrganizationRole';

import AdminRoleModal from './AdminRoleModal';

const { handleError } = vi.hoisted(() => ({ handleError: vi.fn() }));

vi.mock('@proton/account/organizationRoleDetails', () => ({
    organizationRoleDetailsThunk: vi.fn(() => ({ type: 'fetch' })),
}));
vi.mock('@proton/account/organizationRoleDetails/actions', () => ({
    createCustomOrganizationRole: vi.fn((fields) => ({ type: 'create', fields })),
    updateCustomOrganizationRole: vi.fn((fields) => ({ type: 'update', fields })),
}));
vi.mock('@proton/redux-shared-store/sharedProvider', () => ({ useDispatch: vi.fn() }));
vi.mock('@proton/app-context/useNotifications', () => ({ useNotifications: vi.fn() }));
vi.mock('@proton/components/hooks/useErrorHandler', () => ({ __esModule: true, default: () => handleError }));

const createNotification = vi.fn();
const onClose = vi.fn();

const buildDetail = (id: string, name: string, type = ROLE_TYPE.CUSTOM): OrganizationRoleDetail => ({
    Role: {
        OrganizationRoleID: id,
        OrganizationID: type === ROLE_TYPE.CUSTOM ? 'org' : null,
        Type: type,
        Name: name,
        Description: type === ROLE_TYPE.CUSTOM ? 'Resets passwords' : null,
        Flags: 0,
        CreateTime: 0,
        UpdateTime: 0,
    },
    AssignmentUserCount: 0,
    AssignmentGroupCount: 0,
    Permissions: ['account.user.read'],
});

const helpdesk = buildDetail('helpdesk', 'Helpdesk');
const owner = buildDetail('owner', PREDEFINED_ROLE_NAME.OWNER, ROLE_TYPE.PREDEFINED);

/** `dispatch` answers the role list for fetches and `onSave` for create and update. */
const renderModal = ({
    detail,
    canEdit = true,
    list = [owner, helpdesk],
    onSave = () => Promise.resolve(helpdesk),
}: {
    detail?: OrganizationRoleDetail;
    canEdit?: boolean;
    list?: OrganizationRoleDetail[];
    onSave?: () => Promise<unknown>;
}) => {
    const dispatch = vi.fn((action: { type: string }) => (action.type === 'fetch' ? Promise.resolve(list) : onSave()));
    vi.mocked(useDispatch).mockReturnValue(dispatch as any);
    vi.mocked(useNotifications).mockReturnValue({ createNotification } as any);
    render(<AdminRoleModal detail={detail} canEdit={canEdit} open onClose={onClose} onExit={vi.fn()} />);
    return dispatch;
};

const getNameInput = () => screen.getByLabelText('Role name');

beforeAll(() => {
    // jsdom has no scrollIntoView, which an invalid form submit calls to show the first error
    Element.prototype.scrollIntoView = vi.fn();
});

beforeEach(() => {
    vi.clearAllMocks();
});

describe('AdminRoleModal', () => {
    it('creates a role with the trimmed fields and closes', async () => {
        renderModal({});

        expect(screen.getByText('Create admin role')).toBeInTheDocument();
        fireEvent.change(getNameInput(), { target: { value: ' Pass Admin ' } });
        fireEvent.change(screen.getByLabelText('Role description'), { target: { value: 'Runs Pass' } });
        fireEvent.click(screen.getByRole('button', { name: 'Save' }));

        await waitFor(() => expect(onClose).toHaveBeenCalled());
        expect(createCustomOrganizationRole).toHaveBeenCalledWith({
            name: ' Pass Admin ',
            description: 'Runs Pass',
            permissions: [],
        });
        expect(createNotification).toHaveBeenCalledWith({ text: 'Role created' });
    });

    it('requires a name', async () => {
        const dispatch = renderModal({});

        fireEvent.click(screen.getByRole('button', { name: 'Save' }));

        expect(await screen.findByText('This field is required')).toBeInTheDocument();
        expect(dispatch).not.toHaveBeenCalled();
    });

    it('rejects names the backend refuses', async () => {
        const dispatch = renderModal({});

        fireEvent.change(getNameInput(), { target: { value: 'Pass-Admin' } });
        fireEvent.click(screen.getByRole('button', { name: 'Save' }));

        expect(await screen.findByText('Use only letters, digits and single spaces between words')).toBeInTheDocument();
        expect(dispatch).not.toHaveBeenCalled();
    });

    it('shows a name taken by another role, ignoring case', async () => {
        renderModal({});

        fireEvent.change(getNameInput(), { target: { value: 'helpdesk' } });
        fireEvent.click(screen.getByRole('button', { name: 'Save' }));

        expect(await screen.findByText('Role name already taken')).toBeInTheDocument();
        expect(createCustomOrganizationRole).not.toHaveBeenCalled();
    });

    it('shows the name as taken when the API says so', async () => {
        renderModal({
            onSave: () =>
                Promise.reject({ status: 422, data: { Code: 2500, Error: 'A role with this name already exists' } }),
        });

        fireEvent.change(getNameInput(), { target: { value: 'Pass Admin' } });
        fireEvent.click(screen.getByRole('button', { name: 'Save' }));

        expect(await screen.findByText('Role name already taken')).toBeInTheDocument();
        expect(handleError).not.toHaveBeenCalled();
        expect(onClose).not.toHaveBeenCalled();
    });

    it('edits the role as it is now, keeping its permissions', async () => {
        const fresh = { ...helpdesk, Permissions: ['account.user.read', 'account.user.update'] };
        renderModal({ detail: helpdesk, list: [owner, fresh] });

        expect(screen.getByText('Edit admin role')).toBeInTheDocument();
        await waitFor(() => expect(getNameInput()).toHaveValue('Helpdesk'));
        expect(screen.getByLabelText('Role description')).toHaveValue('Resets passwords');

        fireEvent.change(getNameInput(), { target: { value: 'Helpdesk' } });
        fireEvent.click(screen.getByRole('button', { name: 'Save' }));

        await waitFor(() => expect(onClose).toHaveBeenCalled());
        expect(updateCustomOrganizationRole).toHaveBeenCalledWith({
            roleID: 'helpdesk',
            name: 'Helpdesk',
            description: 'Resets passwords',
            permissions: ['account.user.read', 'account.user.update'],
        });
        expect(createNotification).toHaveBeenCalledWith({ text: 'Role updated' });
    });

    it('closes when the role no longer exists', async () => {
        renderModal({ detail: helpdesk, list: [owner] });

        await waitFor(() => expect(onClose).toHaveBeenCalled());
        expect(createNotification).toHaveBeenCalledWith({ type: 'error', text: 'This role no longer exists' });
    });

    it('shows a role the user may not edit read-only', async () => {
        renderModal({ detail: owner, canEdit: false });

        await waitFor(() => expect(getNameInput()).toHaveValue('Organization Admin'));
        expect(getNameInput()).toBeDisabled();
        expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
        expect(screen.getByLabelText('Role description')).toBeDisabled();
    });
});
