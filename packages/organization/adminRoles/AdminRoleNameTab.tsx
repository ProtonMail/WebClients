import { c } from 'ttag';

import { InputField } from '@proton/components/components/v2/field/InputField';
import TextAreaTwo from '@proton/components/components/v2/input/TextArea';

const NAME_MAX_LENGTH = 191;
const DESCRIPTION_MAX_LENGTH = 255;

interface Props {
    name: string;
    description: string;
    /** The error to show on the name */
    nameError?: string;
    readOnly: boolean;
    onChangeName: (name: string) => void;
    onChangeDescription: (description: string) => void;
}

/** The name and description of a role. */
const AdminRoleNameTab = ({ name, description, nameError, readOnly, onChangeName, onChangeDescription }: Props) => (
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
                    error={nameError}
                    onValue={onChangeName}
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
                onValue={onChangeDescription}
            />
        </div>
    </div>
);

export default AdminRoleNameTab;
