import { c, msgid } from 'ttag';

import { useAddresses } from '@proton/account/addresses/hooks';
import { useMember } from '@proton/account/member/hook';
import { useUser } from '@proton/account/user/hooks';
import ConnectGmailButton from '@proton/activation/src/components/SettingsArea/ConnectGmailButton';
import useBYOEAddressesCounts from '@proton/activation/src/hooks/useBYOEAddressesCounts';
import { EASY_SWITCH_SOURCES } from '@proton/activation/src/interface';
import { Button } from '@proton/atoms/Button/Button';
import { Loader } from '@proton/atoms/Loader/Loader';
import BYOEClaimProtonAddressModal from '@proton/byoe/src/components/BYOEClaimProtonAddressModal/BYOEClaimProtonAddressModal';
import { BYOE_CLAIM_PROTON_ADDRESS_SOURCE } from '@proton/byoe/src/constants';
import useBYOEFeatureStatus from '@proton/byoe/src/hooks/useBYOEFeatureStatus';
import Alert from '@proton/components/components/alert/Alert';
import useModalState from '@proton/components/components/modalTwo/useModalState';
import MailUpsellButton from '@proton/components/components/upsell/MailUpsellButton';
import UpsellModal from '@proton/components/components/upsell/UpsellModal/UpsellModal';
import { SettingsCardActions, SettingsCardBody } from '@proton/components/containers/account/SettingsCardSection';
import {
    APPS,
    APP_UPSELL_REF_PATH,
    BRAND_NAME,
    MAIL_UPSELL_PATHS,
    UPSELL_COMPONENT,
} from '@proton/shared/lib/constants';
import { getIsBYOEOnlyAccount } from '@proton/shared/lib/helpers/address';
import { getUpsellRef } from '@proton/shared/lib/helpers/ref';
import addressesImg from '@proton/styles/assets/img/illustrations/new-upsells-img/addresses.svg';

import AddAddressButton from './AddAddressButton';
import AddressesTable from './AddressesTable';

const upsellRef = getUpsellRef({
    app: APP_UPSELL_REF_PATH.MAIL_UPSELL_REF_PATH,
    component: UPSELL_COMPONENT.MODAL,
    feature: MAIL_UPSELL_PATHS.UNLIMITED_ADDRESSES,
    isSettings: true,
});

const hintClassName = 'color-weak text-sm mt-1 mb-0';

/** The signed-in user's own addresses in Mail settings, with the Mail upsells. */
const MyAddresses = () => {
    const [user] = useUser();
    const [addresses, loadingAddresses] = useAddresses();
    const [member, loadingMember] = useMember();
    const [hasAccessToBYOE] = useBYOEFeatureStatus();
    const { byoeAddressesAvailableCount, maxBYOEAddresses } = useBYOEAddressesCounts();
    const [upsellModalProps, handleUpsellModalDisplay, renderUpsellModal] = useModalState();
    const [claimProtonAddressModalProps, setClaimProtonAddressModalOpen, renderClaimProtonAddressModal] =
        useModalState();

    // The self member decides whether "Add address" shows, so wait for it instead of shifting the table
    if (loadingMember) {
        return <Loader />;
    }

    if (!loadingAddresses && !addresses?.length) {
        return <Alert className="mb-4">{c('Info').t`No addresses exist`}</Alert>;
    }

    // Users outside an organization get an empty member
    const selfMember = member?.ID ? member : undefined;
    const canAddAddress = user.isAdmin && user.hasPaidMail && user.isSelf && !!selfMember;
    const showClaimProtonAddressButton = user.isFree && getIsBYOEOnlyAccount(addresses);

    const actions = [
        canAddAddress && <AddAddressButton key="add" member={selfMember} isCard />,
        !user.hasPaidMail && !showClaimProtonAddressButton && (
            <div key="upsell">
                <MailUpsellButton
                    onClick={() => handleUpsellModalDisplay(true)}
                    text={c('Action').t`Get more addresses`}
                />
                <p className={hintClassName}>{c('Label').t`0 of 1 email address available`}</p>
            </div>
        ),
        !user.hasPaidMail && showClaimProtonAddressButton && (
            <div key="claim">
                <Button onClick={() => setClaimProtonAddressModalOpen(true)}>
                    {c('Action').t`Claim ${BRAND_NAME} address`}
                </Button>
                <p className={hintClassName}>{c('Label').t`1 of 1 email address available`}</p>
            </div>
        ),
        hasAccessToBYOE && (
            <div key="byoe">
                <ConnectGmailButton
                    buttonText={c('Action').t`Connect Gmail address`}
                    source={EASY_SWITCH_SOURCES.ACCOUNT_WEB_ADDRESSES_BYOE}
                />
                <p className={hintClassName}>
                    {c('Label BYOE').ngettext(
                        msgid`${byoeAddressesAvailableCount} of ${maxBYOEAddresses} email address available`,
                        `${byoeAddressesAvailableCount} of ${maxBYOEAddresses} email addresses available`,
                        byoeAddressesAvailableCount
                    )}
                </p>
            </div>
        ),
    ].filter(Boolean);

    return (
        <>
            {actions.length > 0 && <SettingsCardActions>{actions}</SettingsCardActions>}

            <SettingsCardBody flush>
                <AddressesTable member={selfMember} addresses={addresses} loading={loadingAddresses} card />
            </SettingsCardBody>

            {renderUpsellModal && (
                <UpsellModal
                    title={c('Title').t`An address for each role`}
                    description={c('Description')
                        .t`Keep different parts of your life separate and your inbox organized with additional addresses.`}
                    modalProps={upsellModalProps}
                    illustration={addressesImg}
                    upsellRef={upsellRef}
                />
            )}

            {renderClaimProtonAddressModal && (
                <BYOEClaimProtonAddressModal
                    toApp={APPS.PROTONMAIL}
                    source={BYOE_CLAIM_PROTON_ADDRESS_SOURCE.ADD_ADDRESS_FREE}
                    {...claimProtonAddressModalProps}
                />
            )}
        </>
    );
};

export default MyAddresses;
