import { c } from 'ttag';

export const getDeviceIconText = (name: string) => {
    return `${c('Label').t`Device`} - ${name}`;
};
