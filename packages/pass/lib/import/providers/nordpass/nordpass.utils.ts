import { c } from 'ttag';

import type { DeobfuscatedItemExtraField, ItemContent, ItemExtraField } from '../../../../types/data/items';
import type { IdentityFieldName } from '../../../../types/forms/item';
import { truthy } from '../../../../utils/fp/predicates';
import { safeCall } from '../../../../utils/fp/safe-call';
import { formatISODate } from '../../../../utils/time/format';
import { itemBuilder } from '../../../items/item.builder';
import { obfuscateExtraFields } from '../../../items/item.obfuscation';
import type { NordPassExtraField, NordPassItem } from './nordpass.types';

export const NORDPASS_EXPECTED_HEADERS: (keyof NordPassItem)[] = [
    'name',
    'url',
    'username',
    'password',
    'note',
    'cardholdername',
    'cardnumber',
    'cvc',
    'expirydate',
    'zipcode',
    'folder',
    'full_name',
    'phone_number',
    'email', // not used for "Login" items, maybe for "Personal Info" items instead
    'address1',
    'address2',
    'city',
    'country',
    'state',
    'type',
];

const NORDPASS_IDENTITY_FIELD_MAP: Record<string, IdentityFieldName> = {
    url: 'website',
    zipcode: 'zipOrPostalCode',
    full_name: 'fullName',
    phone_number: 'phoneNumber',
    email: 'email',
    address1: 'streetAddress',
    address2: 'streetAddress',
    city: 'city',
    country: 'countryOrRegion',
    state: 'stateOrProvince',
};

const parseNordPassExtraFields = (item: NordPassItem): DeobfuscatedItemExtraField[] => {
    if (!item.custom_fields) return [];

    const fields = safeCall((): NordPassExtraField[] => JSON.parse(item.custom_fields!))() ?? [];

    return fields.map<DeobfuscatedItemExtraField>(({ type, value: content, label: fieldName }) => {
        switch (type) {
            case 'text':
                return { type: 'text', data: { content }, fieldName };
            case 'hidden':
                return { type: 'hidden', data: { content }, fieldName };
            case 'date':
                const date = new Date(content);
                if (isNaN(+date)) return { type: 'text', data: { content }, fieldName };
                const timestamp = formatISODate(date);
                return { type: 'timestamp', data: { timestamp }, fieldName };
        }
    });
};

export const extractNordPassExtraFields = (item: NordPassItem): ItemExtraField[] =>
    obfuscateExtraFields(parseNordPassExtraFields(item));

export const extractNordPassIdentity = (importItem: NordPassItem): ItemContent<'identity'> => {
    const item = itemBuilder('identity');

    Object.entries(importItem).forEach(([key, value]) => {
        const field = NORDPASS_IDENTITY_FIELD_MAP[key];
        if (!field || !value) return;
        item.set('content', (content) => content.set(field, (current) => (current ? `${current} ${value}` : value)));
    });

    const sectionFields = parseNordPassExtraFields(importItem).filter(truthy);
    if (sectionFields.length > 0) {
        const sectionName = c('Label').t`Extra fields`;
        item.set('content', (content) => content.set('extraSections', [{ sectionName, sectionFields }]));
    }

    return item.data.content;
};
