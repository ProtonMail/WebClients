import { c } from 'ttag';

import { Href } from '@proton/atoms/Href/Href';
import { IcQuestionCircle } from '@proton/icons/icons/IcQuestionCircle';
import { getZoneManagerDetails } from '@proton/shared/lib/domains/zoneManagerDetails';
import type { ZoneManager } from '@proton/shared/lib/domains/zoneManagers';
import { getKnowledgeBaseUrl } from '@proton/shared/lib/helpers/url';

interface Props {
    zoneManager?: ZoneManager;
}

const DomainHelp = ({ zoneManager }: Props) => {
    const zoneManagerDetails = zoneManager ? getZoneManagerDetails(zoneManager) : undefined;
    const guideLink = (
        <Href href={zoneManagerDetails?.knowledgeBaseUrl ?? getKnowledgeBaseUrl('/custom-domain')} key="guide">
            {c('Link').t`here`}
        </Href>
    );
    const providerName = zoneManagerDetails?.name;

    return (
        <div className="bg-weak border border-weak rounded-xl p-5">
            <h4 className="flex flex-nowrap items-center gap-2 text-lg text-bold mt-0 mb-2">
                <IcQuestionCircle size={5} className="shrink-0" />
                {c('Title').t`Need help?`}
            </h4>
            <p className="m-0 color-weak">
                {providerName
                    ? c('Info').jt`Read about where and how to update your ${providerName} DNS ${guideLink}.`
                    : c('Info').jt`Read about where and how to update your DNS ${guideLink}.`}
            </p>
        </div>
    );
};

export default DomainHelp;
