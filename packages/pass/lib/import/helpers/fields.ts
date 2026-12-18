import { c } from 'ttag';

import type { DeobfuscatedItemExtraField, ItemExtraField } from '../../../types/data/items';
import type { ItemImportIntent } from '../../../types/data/items.dto';
import type { ExtraFieldType } from '../../../types/protobuf';
import { isEmptyString } from '../../../utils/string/is-empty-string';

const getDefaultFieldName = (type: ExtraFieldType): string => {
    switch (type) {
        case 'text':
            return c('Label').t`Text`;
        case 'hidden':
            return c('Label').t`Hidden`;
        case 'totp':
            return c('Label').t`TOTP`;
        case 'timestamp':
            return c('Label').t`Date`;
    }
};

const nameField = <T extends ItemExtraField | DeobfuscatedItemExtraField>(field: T): T =>
    isEmptyString(field.fieldName) ? { ...field, fieldName: getDefaultFieldName(field.type) } : field;

const nameSectionFields = <T extends { sectionFields: DeobfuscatedItemExtraField[] }>(section: T): T => ({
    ...section,
    sectionFields: section.sectionFields.map(nameField),
});

const nameSections = <T extends { sections: { sectionFields: DeobfuscatedItemExtraField[] }[] }>(content: T): T => ({
    ...content,
    sections: content.sections.map(nameSectionFields),
});

/** Item forms require a name on every field: give a default one to
 * fields that other password managers export without a name */
export const nameUnnamedFields = (item: ItemImportIntent): ItemImportIntent => {
    const extraFields = item.extraFields.map(nameField);

    switch (item.type) {
        case 'identity':
            const { content } = item;
            return {
                ...item,
                extraFields,
                content: {
                    ...content,
                    extraPersonalDetails: content.extraPersonalDetails.map(nameField),
                    extraAddressDetails: content.extraAddressDetails.map(nameField),
                    extraContactDetails: content.extraContactDetails.map(nameField),
                    extraWorkDetails: content.extraWorkDetails.map(nameField),
                    extraSections: content.extraSections.map(nameSectionFields),
                },
            };
        case 'custom':
            return { ...item, extraFields, content: nameSections(item.content) };
        case 'sshKey':
            return { ...item, extraFields, content: nameSections(item.content) };
        case 'wifi':
            return { ...item, extraFields, content: nameSections(item.content) };
        default:
            return { ...item, extraFields };
    }
};
