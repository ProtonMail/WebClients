import { useEffect, useState } from 'react';

import { c } from 'ttag';

import { useApi } from '@proton/app-context/useApi';
import { Button } from '@proton/atoms/Button/Button';
import { CircleLoader } from '@proton/atoms/CircleLoader/CircleLoader';
import { Href } from '@proton/atoms/Href/Href';
import LumoLogo from '@proton/components/components/logo/LumoLogo';
import type { SessionNotificationMethodProps } from '@proton/components/containers/api/humanVerification/HumanVerificationForm';
import Text from '@proton/components/containers/api/humanVerification/Text';
import useLoading from '@proton/hooks/useLoading';
import { LUMO_SHORT_APP_NAME } from '@proton/shared/lib/constants';
import { getAbuseURL, getKnowledgeBaseUrl } from '@proton/shared/lib/helpers/url';
import noop from '@proton/utils/noop';

import SessionApprovalIllustration from './SessionApprovalIllustration';
import { SessionVerificationStatusPoller } from './sessionVerificationStatusPoller';

const FALLBACK_DELAY_MS = 10000;

interface Props extends SessionNotificationMethodProps {
    // Only the account sign-in page passes it
    onGetHelpFromLumo?: () => void;
}

// `destinations` are ready-to-render app names, listed in full: only the backend knows which sessions can approve
const SessionNotificationMethod = ({ uid, destinations = [], onSubmit, onError, onGetHelpFromLumo }: Props) => {
    // The app's api: the held session's own credentials get a 401 once the sign-in is denied.
    const api = useApi();
    const [checking, withChecking] = useLoading();
    const [showFallback, setShowFallback] = useState(false);
    // Lumo is offered first and gives way to support once it has been tried: the two are
    // alternatives, and showing both at once asks the user to choose a support channel while
    // they are already stuck.
    const [lumoOffered, setLumoOffered] = useState(false);
    const [refusedError, setRefusedError] = useState<unknown>();
    const [notApprovedYet, setNotApprovedYet] = useState(false);
    const [poller] = useState(
        () =>
            new SessionVerificationStatusPoller({
                api,
                uid,
                onApproved: () => onSubmit('', 'session-notification'),
                onRefused: setRefusedError,
            })
    );
    const viewRequest = <strong key="view-request">{c('Action').t`View request`}</strong>;
    const contactSupport = <Href key="contact-support" href={getAbuseURL()}>{c('Link').t`Contact support`}</Href>;

    useEffect(() => {
        poller.start();
        return () => poller.stop();
    }, []);

    useEffect(() => {
        const timer = setTimeout(() => {
            setShowFallback(true);
        }, FALLBACK_DELAY_MS);
        return () => clearTimeout(timer);
    }, []);

    if (refusedError !== undefined) {
        return (
            <>
                <p className="mt-0 mb-4 color-weak text-break" role="alert">
                    {c('Info')
                        .t`This sign-in wasn't approved. It was denied from another session or the request expired.`}
                </p>
                <Button fullWidth size="large" color="norm" type="button" onClick={() => onError(refusedError)}>
                    {c('Action').t`Back to sign in`}
                </Button>
            </>
        );
    }

    return (
        <>
            <Text className="mb-4">
                <span>{c('Info').t`To protect your account, we need to make sure it's you.`} </span>
                <Href href={getKnowledgeBaseUrl('/approve-suspicious-login-from-another-device')}>{c('Link')
                    .t`Learn more`}</Href>
            </Text>

            <div className="mb-4 mx-auto w-custom" style={{ '--w-custom': '15rem' }} aria-hidden="true">
                <SessionApprovalIllustration />
            </div>

            <div className="mb-4">
                <p className="text-semibold mt-0 mb-1">{c('Title').t`How to approve this session`}</p>
                <ol className="m-0 mb-4 pl-5 color-weak">
                    <li className="mb-1">
                        {c('Info').t`Open one of your active sessions on your other device:`}
                        {destinations.length > 0 && (
                            <ul className="mt-1 mb-0 pl-5">
                                {destinations.map((name) => (
                                    <li key={name} className="mb-1">
                                        {name}
                                    </li>
                                ))}
                            </ul>
                        )}
                    </li>
                    <li>{c('Info').jt`Click ${viewRequest}, then follow the prompts.`}</li>
                </ol>
                <p className="m-0 color-weak">
                    {c('Info')
                        .t`If the prompt doesn't show, go to your account settings in any of the apps or web browsers listed above.`}
                </p>
            </div>

            {!showFallback ? (
                <>
                    <div className="flex flex-nowrap items-center justify-center gap-2 color-weak mb-1">
                        <CircleLoader />
                        <span>{c('Info').t`Waiting for your approval…`}</span>
                    </div>
                    <Text className="text-center text-xs">
                        {c('Info').t`This page will continue to the next step.`}
                    </Text>
                </>
            ) : (
                <>
                    <p className="mt-0 mb-2 text-center color-weak">{c('Info').t`Already approved this sign-in?`}</p>
                    <div className="text-center mb-2">
                        <Button
                            size="large"
                            color="norm"
                            type="button"
                            className="w-custom"
                            style={{ '--w-custom': '16rem' }}
                            loading={checking}
                            onClick={() => {
                                setNotApprovedYet(false);
                                // The poller reports a refusal itself, and other errors are transient.
                                withChecking(poller.check())
                                    .then((pending) => setNotApprovedYet(pending === true))
                                    .catch(noop);
                            }}
                        >
                            {c('Action').t`Continue`}
                        </Button>
                    </div>
                    {notApprovedYet && (
                        <p className="mt-0 mb-2 text-center color-danger" role="alert">
                            {c('Info').t`Not approved yet. Approve the sign-in on your other device, then try again.`}
                        </p>
                    )}
                    {onGetHelpFromLumo && !lumoOffered ? (
                        <div className="text-center">
                            {/* Shaped like the sign-in page's own Lumo launcher - pill, cat icon, quiet
                                border - so it reads as the same affordance the user may have already
                                seen in the corner, rather than a second unrelated help button. */}
                            <Button
                                pill
                                shape="outline"
                                size="small"
                                className="inline-flex flex-nowrap items-center gap-2 py-0.5 pl-0.5 pr-3"
                                onClick={() => {
                                    onGetHelpFromLumo();
                                    setLumoOffered(true);
                                }}
                            >
                                <span
                                    className="flex items-center justify-center rounded-full bg-weak shrink-0 ratio-square w-custom"
                                    style={{ '--w-custom': '1.5rem' }}
                                >
                                    <LumoLogo variant="glyph-only" hasTitle={false} size={4} />
                                </span>
                                <span className="text-sm text-semibold">
                                    {c('Action').t`Get help from ${LUMO_SHORT_APP_NAME}`}
                                </span>
                            </Button>
                        </div>
                    ) : (
                        <Text className="text-center">{c('Info').jt`Having problems? ${contactSupport}`}</Text>
                    )}
                </>
            )}
        </>
    );
};

export default SessionNotificationMethod;
