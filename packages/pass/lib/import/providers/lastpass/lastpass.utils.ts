import { c } from 'ttag';

import type { DeobfuscatedItemExtraField, ItemContent } from '../../../../types/data/items';
import type { IdentityFieldName } from '../../../../types/forms/item';
import type { Maybe, MaybeNull } from '../../../../types/utils';
import { truthy } from '../../../../utils/fp/predicates';
import { itemBuilder } from '../../../items/item.builder';
import type { LastPassItem } from './lastpass.types';

const KEY_SEPARATOR = ':';

export const LASTPASS_EXPECTED_HEADERS: (keyof LastPassItem)[] = [
    'url',
    'username',
    'password',
    'extra',
    'name',
    'grouping',
    'fav',
];

const LAST_PASS_IDENTITY_FIELD_MAP: Record<string, IdentityFieldName> = {
    'First Name': 'firstName',
    'Middle Name': 'middleName',
    'Last Name': 'lastName',
    Gender: 'gender',
    Birthday: 'birthdate',
    Company: 'company',
    'Address 1': 'streetAddress',
    'Address 2': 'streetAddress',
    'Address 3': 'streetAddress',
    'City / Town': 'city',
    County: 'county',
    State: 'stateOrProvince',
    'Zip / Postal Code': 'zipOrPostalCode',
    Country: 'countryOrRegion',
    'Email Address': 'email',
    Phone: 'phoneNumber',
};

const LAST_PASS_PHONE_KEYS = ['Phone', 'Evening Phone', 'Mobile Phone', 'Fax'];

/** match key and get the value: 'NoteType:Credit Card' */
export const extractLastPassFieldValue = (value: Maybe<string>, key: string) => {
    if (!value) return null;
    const match = value.match(new RegExp(`${key}${KEY_SEPARATOR}(.*)`));
    return match && match[1];
};

/** The note is the last line of a secure note and can span several lines */
export const extractLastPassNote = (extra: Maybe<string>): MaybeNull<string> => {
    const match = extra?.match(/(?:^|\n)Notes:([\s\S]*)$/);
    return match ? match[1] : null;
};

export const formatLastPassCCExpirationDate = (extra: LastPassItem['extra']) => {
    /* lastpass exp date format: 'January, 2025' */
    const unformatted = extractLastPassFieldValue(extra, 'Expiration Date');
    if (!unformatted) return null;

    /* Firefox requires a day to be present in the date to be valid */
    const date = new Date(`15 ${unformatted} UTC`);
    return `${String(date.getUTCMonth() + 1).padStart(2, '0')}${date.getUTCFullYear()}`;
};

/** LastPass appends the country code in the number.
 * The phone extension should be appended */
const formatLastPassPhoneNumber = (value: string): string => {
    try {
        const parsedValue = JSON.parse(value);
        return `${parsedValue?.num ?? ''}${parsedValue?.ext ?? ''}`;
    } catch {
        return '';
    }
};

/** LastPass stores birthday's as {month},{day},{year}.
 * It allows empty date parts so we should handle :
 * - `,14,1990` -> `14, 1990`
 * - `December,,1990` -> `December, 1990`
 * - `December,,` -> `December`
 * - `,,` -> `` */
const formatLastPassBirthdate = (value: string): string =>
    value
        .split(',')
        .map((str) => str.trim())
        .filter(truthy)
        .join(', ');

const formatLastPassFieldValue = (key: string, value: string): string => {
    if (LAST_PASS_PHONE_KEYS.includes(key)) return formatLastPassPhoneNumber(value);
    if (key === 'Birthday') return formatLastPassBirthdate(value);
    return value;
};

/** Lines after `Notes:` belong to the note, not to fields */
const extractLastPassFields = (importItem: LastPassItem, excludedLabels?: string[]) => {
    const lines = importItem.extra?.split('\n').slice(1) ?? [];
    const notesIndex = lines.findIndex((line) => line.startsWith('Notes:'));

    return (notesIndex === -1 ? lines : lines.slice(0, notesIndex))
        .map((field) => {
            const sepIndex = field.indexOf(KEY_SEPARATOR);
            if (sepIndex === -1) return null;

            const key = field.slice(0, sepIndex);
            if (excludedLabels?.includes(key) || key === 'Language') return null;

            const value = field.slice(sepIndex + KEY_SEPARATOR.length);

            return [key, value] as const;
        })
        .filter(truthy);
};

const toLastPassExtraField = ([label, value]: readonly [string, string]): DeobfuscatedItemExtraField => ({
    fieldName: label || c('Label').t`Text`,
    type: label.toLowerCase().includes('password') ? 'hidden' : 'text',
    data: { content: value ?? '' },
});

export const extractLastPassIdentity = (importItem: LastPassItem): ItemContent<'identity'> => {
    const item = itemBuilder('identity');
    const extraFields: DeobfuscatedItemExtraField[] = [];

    extractLastPassFields(importItem).forEach(([key, value]) => {
        const formatted = formatLastPassFieldValue(key, value);
        if (!formatted) return;

        const field = LAST_PASS_IDENTITY_FIELD_MAP[key];
        if (!field) return extraFields.push(toLastPassExtraField([key, formatted]));

        item.set('content', (content) =>
            content.set(field, (current) => (current ? `${current} ${formatted}` : formatted))
        );
    });

    if (extraFields.length > 0) {
        const sectionName = c('Label').t`Extra fields`;
        item.set('content', (content) => content.set('extraSections', [{ sectionName, sectionFields: extraFields }]));
    }

    return item.data.content;
};

export const extractLastPassExtraFields = (
    importItem: LastPassItem,
    excludedLabels?: string[]
): DeobfuscatedItemExtraField[] => extractLastPassFields(importItem, excludedLabels).map(toLastPassExtraField);
