import { c, msgid } from 'ttag';

import type { BadgeType } from '@proton/components/components/badge/Badge';
import { Badge } from '@proton/components/components/badge/Badge';
import { BRAND_NAME } from '@proton/shared/lib/constants';
import type { DomainAddress } from '@proton/shared/lib/interfaces/Address';
import type { Domain } from '@proton/shared/lib/interfaces/Domain';
import {
    DKIM_STATE,
    DMARC_STATE,
    DOMAIN_STATE,
    DOMAIN_TYPE,
    MX_STATE,
    SPF_STATE,
    VERIFY_STATE,
} from '@proton/shared/lib/interfaces/Domain';

const VERIFY_TYPES = {
    [VERIFY_STATE.VERIFY_STATE_DEFAULT]: 'origin',
    [VERIFY_STATE.VERIFY_STATE_EXIST]: 'error',
    [VERIFY_STATE.VERIFY_STATE_GOOD]: 'success',
} satisfies { [key in VERIFY_STATE]: BadgeType };

const MX_TYPES = {
    [MX_STATE.MX_STATE_DEFAULT]: 'origin',
    [MX_STATE.MX_STATE_NO_US]: 'error',
    [MX_STATE.MX_STATE_INC_US]: 'error',
    [MX_STATE.MX_STATE_GOOD]: 'success',
    [MX_STATE.MX_STATE_BACKUP]: 'warning',
} satisfies { [key in MX_STATE]: BadgeType };

const SPF_TYPES = {
    [SPF_STATE.SPF_STATE_DEFAULT]: 'origin',
    [SPF_STATE.SPF_STATE_ONE]: 'error',
    [SPF_STATE.SPF_STATE_MULT]: 'error',
    [SPF_STATE.SPF_STATE_GOOD]: 'success',
} satisfies { [key in SPF_STATE]: BadgeType };

const DKIM_TYPES = {
    [DKIM_STATE.DKIM_STATE_DEFAULT]: 'origin',
    [DKIM_STATE.DKIM_STATE_ERROR]: 'error',
    [DKIM_STATE.DKIM_STATE_GOOD]: 'success',
    [DKIM_STATE.DKIM_STATE_WARNING]: 'warning',
    [DKIM_STATE.DKIM_STATE_DELEGATED]: 'origin',
} satisfies { [key in DKIM_STATE]: BadgeType };

const DMARC_TYPES = {
    [DMARC_STATE.DMARC_STATE_DEFAULT]: 'origin',
    [DMARC_STATE.DMARC_STATE_ONE]: 'error',
    [DMARC_STATE.DMARC_STATE_MULT]: 'error',
    [DMARC_STATE.DMARC_STATE_GOOD]: 'success',
    [DMARC_STATE.DMARC_STATE_RELAXED]: 'origin',
} satisfies { [key in DMARC_STATE]: BadgeType };

interface Props {
    domain: Domain;
    domainAddresses: DomainAddress[];
}

/**
 * A Proton subdomain is usable from the moment it is claimed, so having no address on it yet is a normal starting
 * state rather than the misconfiguration the red badge warns about on a connected custom domain.
 */
const getAddressesBadgeType = (domain: Domain, addressCount: number): BadgeType => {
    switch (true) {
        case domain.State === DOMAIN_STATE.DOMAIN_STATE_VERIFIED && addressCount > 0:
            return 'success';
        case domain.Type === DOMAIN_TYPE.PROTON_SUB && addressCount === 0:
            return 'origin';
        default:
            return 'error';
    }
};

const DomainStatus = ({ domain, domainAddresses }: Props) => {
    const n = domainAddresses.length;

    const catchAllEnabled = domainAddresses.some((address) => address.CatchAll);

    const badges: { text: string; type: BadgeType }[] = [
        { text: c('Domain label').t`Verified`, type: VERIFY_TYPES[domain.VerifyState] },
        {
            text: c('Info').ngettext(msgid`${n} address`, `${n} addresses`, n),
            type: getAddressesBadgeType(domain, n),
        },
        /**
         * The MX, SPF, DKIM and DMARC records of a Proton subdomain live on the apex and are never checked per
         * subdomain, so their per-record states stay at their default and would render as four meaningless badges.
         */
        ...(domain.Type === DOMAIN_TYPE.PROTON_SUB
            ? [{ text: c('Domain label').t`DNS managed by ${BRAND_NAME}`, type: 'origin' as const }]
            : [
                  { text: 'MX', type: MX_TYPES[domain.MxState] },
                  { text: 'SPF', type: SPF_TYPES[domain.SpfState] },
                  { text: 'DKIM', type: DKIM_TYPES[domain.DKIM.State] },
                  { text: 'DMARC', type: DMARC_TYPES[domain.DmarcState] },
              ]),
        { text: 'CATCH-ALL', type: catchAllEnabled ? 'success' : 'origin' },
    ];

    return (
        <>
            {badges.map(({ text, type }) => (
                <Badge key={text} type={type} className="mb-1 mr-1">
                    {text}
                </Badge>
            ))}
        </>
    );
};

export default DomainStatus;
