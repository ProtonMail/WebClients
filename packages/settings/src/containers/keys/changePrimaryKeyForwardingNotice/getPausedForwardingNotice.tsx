import { c } from 'ttag';

import { getMailRouteTitles } from '@proton/components/containers/account/constants/settingsRouteTitles';
import getBoldFormattedText from '@proton/components/helpers/getBoldFormattedText';

const getPausedForwardingNotice = () => {
    const autoReplySettingsTitle = getMailRouteTitles().autoReply;
    return getBoldFormattedText(
        c('Info')
            .t`Existing end-to-end encrypted email forwardings will need to be manually re-enabled under **${autoReplySettingsTitle}** in settings.`
    );
};

export default getPausedForwardingNotice;
