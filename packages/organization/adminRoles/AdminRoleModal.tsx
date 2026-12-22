import { type FormEvent, useEffect, useState } from 'react';

import { c } from 'ttag';

import { organizationRoleDetailsThunk } from '@proton/account/organizationRoleDetails';
import {
    createCustomOrganizationRole,
    updateCustomOrganizationRole,
} from '@proton/account/organizationRoleDetails/actions';
import { getTranslatedRoleName, isRoleNameTaken, isValidRoleName } from '@proton/account/organizationRoles/helpers';
import { useNotifications } from '@proton/app-context/useNotifications';
import { Button } from '@proton/atoms/Button/Button';
import { CircleLoader } from '@proton/atoms/CircleLoader/CircleLoader';
import ModalTwo from '@proton/components/components/modalTwo/Modal';
import ModalTwoFooter from '@proton/components/components/modalTwo/ModalFooter';
import type { ModalStateProps } from '@proton/components/components/modalTwo/useModalState';
import { InputField } from '@proton/components/components/v2/field/InputField';
import TextAreaTwo from '@proton/components/components/v2/input/TextArea';
import useFormErrors from '@proton/components/components/v2/useFormErrors';
import useErrorHandler from '@proton/components/hooks/useErrorHandler';
import useLoading from '@proton/hooks/useLoading';
import { useDispatch } from '@proton/redux-shared-store/sharedProvider';
import { CacheType } from '@proton/redux-utilities/interface';
import { getApiError } from '@proton/shared/lib/api/helpers/apiErrorHelper';
import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors';
import { requiredValidator } from '@proton/shared/lib/helpers/formValidators';
import type { OrganizationRoleDetail } from '@proton/shared/lib/interfaces/OrganizationRole';

import ModalHeaderWithTabs from '../members/rolesAndPermissions/ModalHeaderWithTabs';

const NAME_MAX_LENGTH = 191;
const DESCRIPTION_MAX_LENGTH = 255;

interface Props extends ModalStateProps {
    /** The role to show, or none to create one */
    detail?: OrganizationRoleDetail;
    /** The user may change the role's name, description and permissions */
    canEdit: boolean;
}

/** Creates a custom role, or shows and edits an existing role. */
const AdminRoleModal = ({ detail, canEdit, ...modalProps }: Props) => {
    const dispatch = useDispatch();
    const { createNotification } = useNotifications();
    const handleError = useErrorHandler();
    const { validator, onFormSubmit } = useFormErrors();
    const [saving, withSaving] = useLoading();
    const roleID = detail?.Role.OrganizationRoleID;
    const isCreate = !roleID;

    // The edit starts from the role as it is now, not from the list loaded with the page (tech spec)
    const [current, setCurrent] = useState<OrganizationRoleDetail>();
    const [loaded, setLoaded] = useState(isCreate);
    const [name, setName] = useState('');
    const [description, setDescription] = useState('');
    const [nameTaken, setNameTaken] = useState(false);
    const [tabIndex, setTabIndex] = useState(0);

    useEffect(() => {
        if (isCreate) {
            return;
        }
        dispatch(organizationRoleDetailsThunk({ cache: CacheType.None }))
            .then((roleDetails) => {
                const fresh = roleDetails.find(({ Role }) => Role.OrganizationRoleID === roleID);
                if (!fresh) {
                    createNotification({ type: 'error', text: c('Error').t`This role no longer exists` });
                    modalProps.onClose?.();
                    return;
                }
                setCurrent(fresh);
                setName(getTranslatedRoleName(fresh.Role));
                setDescription(fresh.Role.Description ?? '');
                setLoaded(true);
            })
            .catch((error) => {
                handleError(error);
                modalProps.onClose?.();
            });
    }, []);

    const readOnly = !canEdit;
    const trimmedName = name.trim();

    const getNameError = () => {
        if (nameTaken) {
            return c('Error').t`Role name already taken`;
        }
        if (trimmedName && !isValidRoleName(trimmedName)) {
            return c('Error').t`Use only letters, digits and single spaces between words`;
        }
    };

    const save = async () => {
        const fields = { name, description, permissions: current?.Permissions ?? [] };
        try {
            // A fresh list, so a name taken since the modal opened shows on the field
            const roleDetails = await dispatch(organizationRoleDetailsThunk({ cache: CacheType.None }));
            if (isRoleNameTaken({ name, roles: roleDetails.map(({ Role }) => Role), roleID })) {
                setNameTaken(true);
                setTabIndex(0);
                return;
            }
            if (roleID) {
                await dispatch(updateCustomOrganizationRole({ roleID, ...fields }));
                createNotification({ text: c('Success').t`Role updated` });
            } else {
                await dispatch(createCustomOrganizationRole(fields));
                createNotification({ text: c('Success').t`Role created` });
            }
            modalProps.onClose?.();
        } catch (error) {
            if (getApiError(error).code === API_CUSTOM_ERROR_CODES.ALREADY_EXISTS) {
                setNameTaken(true);
                setTabIndex(0);
                return;
            }
            handleError(error);
        }
    };

    const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (readOnly || saving) {
            return;
        }
        if (!onFormSubmit(event.currentTarget) || getNameError()) {
            setTabIndex(0);
            return;
        }
        void withSaving(save());
    };

    const nameTab = (
        <div className="flex flex-column gap-8">
            <div className="flex flex-column gap-4">
                <h2 className="text-bold text-lg m-0">{c('Title').t`Role details`}</h2>
                <p className="color-weak m-0">{c('Info').t`Enter the role name and description.`}</p>
            </div>
            <div className="flex flex-column gap-4">
                <div className="max-w-custom" style={{ '--max-w-custom': '19.5rem' }}>
                    <InputField
                        id="admin-role-name"
                        label={c('Label').t`Role name`}
                        value={name}
                        maxLength={NAME_MAX_LENGTH}
                        disabled={readOnly}
                        autoFocus={!readOnly}
                        error={validator([requiredValidator(trimmedName), getNameError() ?? ''])}
                        onValue={(value: string) => {
                            setName(value);
                            setNameTaken(false);
                        }}
                    />
                </div>
                <InputField
                    id="admin-role-description"
                    as={TextAreaTwo}
                    rows={3}
                    style={{ resize: 'vertical' }}
                    label={c('Label').t`Role description`}
                    value={description}
                    maxLength={DESCRIPTION_MAX_LENGTH}
                    disabled={readOnly}
                    onValue={setDescription}
                />
            </div>
        </div>
    );

    const title = isCreate ? c('Title').t`Create admin role` : c('Title').t`Edit admin role`;

    return (
        <ModalTwo as="form" size="xlarge" onSubmit={handleSubmit} {...modalProps}>
            <ModalHeaderWithTabs
                title={title}
                tabIndex={tabIndex}
                onChangeTabIndex={setTabIndex}
                tabs={[
                    {
                        title: c('Title').t`Name`,
                        content: loaded ? (
                            nameTab
                        ) : (
                            <div className="flex justify-center py-8">
                                <CircleLoader size="medium" />
                            </div>
                        ),
                    },
                ]}
                style={{ minBlockSize: '30rem' }}
            />
            <ModalTwoFooter>
                {readOnly ? (
                    <Button className="ml-auto" onClick={modalProps.onClose}>{c('Action').t`Close`}</Button>
                ) : (
                    <>
                        <Button onClick={modalProps.onClose} disabled={saving}>{c('Action').t`Cancel`}</Button>
                        <Button type="submit" color="norm" loading={saving} disabled={!loaded}>
                            {c('Action').t`Save`}
                        </Button>
                    </>
                )}
            </ModalTwoFooter>
        </ModalTwo>
    );
};

export default AdminRoleModal;
