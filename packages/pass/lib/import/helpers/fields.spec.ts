import type { DeobfuscatedItemExtraField } from '../../../types/data/items';
import type { ItemImportIntent } from '../../../types/data/items.dto';
import { WifiSecurity } from '../../../types/protobuf';
import { itemBuilder } from '../../items/item.builder';
import { deobfuscateItem } from '../../items/item.obfuscation';
import { readEnpassData } from '../providers/enpass/enpass.reader';
import { nameUnnamedFields } from './fields';
import {
    importCustomItem,
    importIdentityItem,
    importLoginItem,
    importSshKeyItem,
    importWifiItem,
} from './transformers';

const textField = (fieldName: string): DeobfuscatedItemExtraField => ({
    fieldName,
    type: 'text',
    data: { content: 'value' },
});

const hiddenField = (fieldName: string): DeobfuscatedItemExtraField => ({
    fieldName,
    type: 'hidden',
    data: { content: 'secret' },
});

const fieldNames = (fields: DeobfuscatedItemExtraField[]) => fields.map(({ fieldName }) => fieldName);

const importEnpassLoginWithUnnamedFields = async () => {
    const field = { deleted: 0, type: 'text', uid: 1, value: 'value' };
    const login = {
        category: 'login',
        title: 'Imported login',
        note: '',
        uuid: 'imported-login',
        fields: [
            { ...field, label: '', sensitive: 0 },
            { ...field, label: '', sensitive: 1 },
        ],
    };

    const { vaults } = await readEnpassData(new File([JSON.stringify({ folders: [], items: [login] })], 'enpass.json'));

    return vaults[0].items[0];
};

describe('nameUnnamedFields', () => {
    it('names the fields of an Enpass login exported without a label', async () => {
        const login = nameUnnamedFields(await importEnpassLoginWithUnnamedFields());

        expect(deobfuscateItem(login).extraFields).toEqual([
            { fieldName: 'Text', type: 'text', data: { content: 'value' } },
            { fieldName: 'Hidden', type: 'hidden', data: { content: 'value' } },
        ]);
    });

    it('names fields whose name is only spaces and keeps named fields', () => {
        const login = nameUnnamedFields(
            importLoginItem({ extraFields: [textField('   '), hiddenField('PIN'), textField('Security question')] })
        );

        expect(fieldNames(deobfuscateItem(login).extraFields)).toEqual(['Text', 'PIN', 'Security question']);
    });

    it('names every field type', () => {
        const custom = nameUnnamedFields(
            importCustomItem({
                sections: [
                    {
                        sectionName: 'Imported',
                        sectionFields: [
                            textField(''),
                            hiddenField(''),
                            { fieldName: '', type: 'totp', data: { totpUri: 'otpauth://totp/test?secret=ABC' } },
                            { fieldName: '', type: 'timestamp', data: { timestamp: '2026-11-20' } },
                        ],
                    },
                ],
            })
        ) as ItemImportIntent<'custom'>;

        expect(fieldNames(custom.content.sections[0].sectionFields)).toEqual(['Text', 'Hidden', 'TOTP', 'Date']);
    });

    it('names the fields of an identity', () => {
        const identity = nameUnnamedFields(
            importIdentityItem({
                ...itemBuilder('identity').data.content,
                extraPersonalDetails: [textField('')],
                extraAddressDetails: [textField('')],
                extraContactDetails: [textField('')],
                extraWorkDetails: [textField('')],
                extraSections: [{ sectionName: 'Extra fields', sectionFields: [hiddenField('')] }],
            })
        ) as ItemImportIntent<'identity'>;

        const { content } = identity;
        expect(fieldNames(content.extraPersonalDetails)).toEqual(['Text']);
        expect(fieldNames(content.extraAddressDetails)).toEqual(['Text']);
        expect(fieldNames(content.extraContactDetails)).toEqual(['Text']);
        expect(fieldNames(content.extraWorkDetails)).toEqual(['Text']);
        expect(fieldNames(content.extraSections[0].sectionFields)).toEqual(['Hidden']);
    });

    it('names the fields of SSH key and Wi-Fi sections', () => {
        const sections = [{ sectionName: 'Imported', sectionFields: [textField('')] }];
        const wifi = importWifiItem({ ssid: 'Home', security: WifiSecurity.WPA2 });

        const sshKey = nameUnnamedFields(importSshKeyItem({ sections })) as ItemImportIntent<'sshKey'>;
        const namedWifi = nameUnnamedFields({
            ...wifi,
            content: { ...wifi.content, sections },
        }) as ItemImportIntent<'wifi'>;

        expect(fieldNames(sshKey.content.sections[0].sectionFields)).toEqual(['Text']);
        expect(fieldNames(namedWifi.content.sections[0].sectionFields)).toEqual(['Text']);
    });
});
