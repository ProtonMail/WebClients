import { createOxlintConfig } from '@proton/oxlint-config/createOxlintConfig';
import { refObjectNullOverride } from '@proton/oxlint-config/react19';

export default createOxlintConfig({
    restrictedImports: {
        patterns: [
            {
                // payments-ui depends on this package; it provides the renew notice through `OfferRenewNoticeContext`.
                group: ['@proton/payments-ui', '@proton/payments-ui/*'],
                message: '@proton/offers must not import @proton/payments-ui.',
            },
        ],
    },
    overrides: [refObjectNullOverride],
});
