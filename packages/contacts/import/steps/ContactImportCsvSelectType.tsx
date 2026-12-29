import { Label } from '@proton/atoms/Label/Label';
import { Option } from '@proton/atoms/Option/Option';
import { SelectTwo } from '@proton/atoms/SelectTwo/SelectTwo';
import type { SelectChangeEvent } from '@proton/atoms/SelectTwo/select';
import { getAllTypes } from '@proton/shared/lib/helpers/contacts';

interface Props {
    field?: string;
    value: string;
    onChangeType: (type: string) => void;
}
const ContactImportCsvSelectType = ({ field = '', value, onChangeType }: Props) => {
    const types = getAllTypes();

    const handleChangeType = ({ value }: SelectChangeEvent<string>) => onChangeType(value);

    return (
        <Label className="pt-0">
            <SelectTwo value={value} onChange={handleChangeType}>
                {types[field as keyof typeof types].map((type) => (
                    <Option key={type.value} title={type.text} value={type.value} />
                ))}
            </SelectTwo>
        </Label>
    );
};

export default ContactImportCsvSelectType;
