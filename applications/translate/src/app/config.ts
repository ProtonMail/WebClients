import { getProtonConfig } from '@proton/shared/lib/interfaces/config';

const config = getProtonConfig({
    APP_NAME: 'proton-translate',
    API_URL: '/api',
});

export default config;
