const path = require('path');

const url = 'https://translate.proton.me/';

module.exports = {
    logo: path.resolve('./src/favicon.svg'),
    logoMaskable: path.resolve('./src/icon-maskable.svg'),
    favicons: {
        // The name of the installed app, as for the other apps. What a search result shows is in src/app/lib/pageTitle.ts.
        appName: 'Proton Translate',
        appDescription:
            "Proton Translate is a private translator for text, images, and documents. Your translations aren't stored or used to train AI.",
    },
    url,
    ogImage: `${url}assets/proton-og-image.png`,
    locales: Object.keys(require('./locales/config/locales.json')),
};
