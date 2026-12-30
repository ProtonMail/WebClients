import { createOxlintConfig } from '@proton/oxlint-config/createOxlintConfig';
import { refObjectNullOverride } from '@proton/oxlint-config/react19';

export default createOxlintConfig({
    restrictedImports: {
        rollout: ['deprecated-alert'],
        patterns: [
            {
                group: ['@proton/mail', '@proton/mail/*'],
                message:
                    '@proton/mail-composer must not depend on @proton/mail. Shared message code belongs in @proton/mail-message; app state is passed in by the host.',
            },
        ],
    },
    overrides: [refObjectNullOverride],
});
