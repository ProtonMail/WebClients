import { c } from 'ttag';

import { fileAttachmentBuilder } from '../../../lib/file-attachments/helpers';
import { obfuscateExtraFields } from '../../../lib/items/item.obfuscation';
import type { ShareId } from '../../../types/crypto/pass-types';
import type { DeobfuscatedItem } from '../../../types/data/items';
import type { ItemCreateIntent, ItemEditIntent } from '../../../types/data/items.dto';
import type { CustomItemFormValues } from '../../../types/forms/item';
import type { ItemCustomType } from '../../../types/protobuf';
import { WifiSecurity } from '../../../types/protobuf/item-v1.static';
import type { MaybeNull } from '../../../types/utils';
import { obfuscate } from '../../../utils/obfuscate/xor';
import { uniqueId } from '../../../utils/string/unique-id';
import { type CustomTemplate, customTemplateToFormFields } from './Custom.templates';

type GetNewCustomItemValuesOptions = {
    clone?: MaybeNull<DeobfuscatedItem<ItemCustomType>>;
    shareId: ShareId;
    folderId: MaybeNull<string>;
    template?: CustomTemplate;
    type: ItemCustomType;
};

export const getNewCustomInitialValues = <T extends ItemCustomType>({
    clone,
    shareId,
    folderId = null,
    template,
    type,
}: GetNewCustomItemValuesOptions): CustomItemFormValues<T> => {
    const base = {
        name: clone?.metadata.name ?? '',
        note: clone?.metadata.note ?? '',
        shareId,
        folderId,
        sections: clone?.content.sections || [],
        extraFields: template ? customTemplateToFormFields(template) : (clone?.extraFields ?? []),
        files: fileAttachmentBuilder(),
    };

    const values = ((): CustomItemFormValues<ItemCustomType> => {
        switch (type) {
            case 'custom':
                return { ...base, type };
            case 'sshKey':
                const sshKeyClone = clone?.type === 'sshKey' ? clone : null;
                return {
                    ...base,
                    type,
                    privateKey: sshKeyClone?.content.privateKey ?? '',
                    publicKey: sshKeyClone?.content.publicKey ?? '',
                };
            case 'wifi':
                const wifiClone = clone?.type === 'wifi' ? clone : null;
                return {
                    ...base,
                    type,
                    password: wifiClone?.content.password ?? '',
                    security: wifiClone?.content.security ?? WifiSecurity.UnspecifiedWifiSecurity,
                    ssid: wifiClone?.content.ssid ?? '',
                };
        }
    })();

    return values as CustomItemFormValues<T>;
};

export const getEditCustomInitialValues = <T extends ItemCustomType>(
    item: DeobfuscatedItem<ItemCustomType>,
    shareId: ShareId,
    folderId: MaybeNull<string>
): CustomItemFormValues<T> => {
    const { metadata, content, extraFields } = item;

    const base = {
        name: metadata.name,
        note: metadata.note,
        shareId,
        folderId,
        sections: content.sections,
        extraFields,
        files: fileAttachmentBuilder(),
    };

    const values = ((): CustomItemFormValues<ItemCustomType> => {
        switch (item.type) {
            case 'custom':
                return { ...base, type: 'custom' };

            case 'sshKey':
                const { privateKey, publicKey } = item.content;
                return { ...base, type: 'sshKey', privateKey, publicKey };

            case 'wifi':
                const { password, security, ssid } = item.content;
                return { ...base, type: 'wifi', password, security, ssid };
        }
    })();

    return values as CustomItemFormValues<T>;
};

export const getEditIntent = <T extends ItemCustomType>(
    values: CustomItemFormValues,
    item: DeobfuscatedItem<ItemCustomType>,
    itemId: string,
    lastRevision: number
): ItemEditIntent<T> => {
    const { shareId, name, note, sections, extraFields, files } = values;

    const base = {
        itemId,
        lastRevision,
        shareId,
        metadata: { ...item.metadata, name, note: obfuscate(note) },
        extraFields: obfuscateExtraFields(extraFields),
        files,
    };

    const update = ((): ItemEditIntent<ItemCustomType> => {
        switch (values.type) {
            case 'custom':
                return { ...base, type: 'custom', content: { sections } };

            case 'sshKey':
                const { privateKey, publicKey } = values;
                return { ...base, type: 'sshKey', content: { sections, privateKey: obfuscate(privateKey), publicKey } };

            case 'wifi':
                const { password, security, ssid } = values;
                return { ...base, type: 'wifi', content: { sections, password: obfuscate(password), security, ssid } };
        }
    })();

    return update as ItemEditIntent<T>;
};

export const getCreateIntent = <T extends ItemCustomType>(values: CustomItemFormValues): ItemCreateIntent<T> => {
    const optimisticId = uniqueId();
    const { shareId, folderId, name, note, sections, extraFields, files } = values;

    const base = {
        optimisticId,
        shareId,
        folderId,
        metadata: { name, note: obfuscate(note), itemUuid: optimisticId },
        extraFields: obfuscateExtraFields(extraFields),
        extraData: [],
        files,
    };

    const create = ((): ItemCreateIntent<ItemCustomType> => {
        switch (values.type) {
            case 'custom':
                return { ...base, type: 'custom', content: { sections } };

            case 'sshKey':
                const { privateKey, publicKey } = values;
                return { ...base, type: 'sshKey', content: { sections, privateKey: obfuscate(privateKey), publicKey } };

            case 'wifi':
                const { password, ssid, security } = values;
                return { ...base, type: 'wifi', content: { sections, password: obfuscate(password), ssid, security } };
        }
    })();

    return create as ItemCreateIntent<T>;
};

export const wifiSecurityLabel: Record<WifiSecurity, () => string> = {
    [WifiSecurity.UnspecifiedWifiSecurity]: () => c('Label').t`Unspecified`,
    [WifiSecurity.WPA]: () => 'WPA',
    [WifiSecurity.WPA2]: () => 'WPA2',
    [WifiSecurity.WPA3]: () => 'WPA3',
    [WifiSecurity.WEP]: () => 'WEP',
};

export const WifiSecurities = Object.values(WifiSecurity).filter((val) => typeof val === 'number') as WifiSecurity[];
