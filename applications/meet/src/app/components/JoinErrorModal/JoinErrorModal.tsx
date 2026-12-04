import type { ComponentType, ReactNode, SVGProps } from 'react';

import { c } from 'ttag';

import type { JoinError } from '@proton/meet/store/slices/uiStateSlice';
import { MEET_APP_NAME } from '@proton/shared/lib/constants';
import { isFirefox, isMobile } from '@proton/shared/lib/helpers/browser';
import blockedImg from '@proton/styles/assets/img/meet/blocked-icon.svg';
import lockImg from '@proton/styles/assets/img/meet/lock-icon.png';
import warningImg from '@proton/styles/assets/img/meet/warning-icon.svg';

import { ConfirmationModal } from '../ConfirmationModal/ConfirmationModal';
import { WifiOffIllustration } from './WifiOffIllustration';

interface JoinErrorContent {
    illustration: string | ComponentType<SVGProps<SVGSVGElement>>;
    getTitle: () => string;
    getMessage: () => ReactNode;
    getTips?: () => string[];
    actions: 'retryOrClose' | 'reloadOrClose' | 'close';
    /** 5rem when not given. */
    getImageSize?: () => string;
}

const getSomethingWentWrongMessage = () => c('Info').t`Something went wrong. Please try again.`;
const getTurnOffVpnOrProxyTip = () => c('Info').t`Turn off any VPN or proxy`;

const getFirefoxPeerConnectionMessage = () => {
    const configPage = <strong key="config-page">about:config</strong>;
    const preference = <strong key="preference">media.peerconnection.enabled</strong>;
    const value = <strong key="value">true</strong>;

    // translator: full sentence is "In Firefox, open about:config and set media.peerconnection.enabled to true." where "about:config", "media.peerconnection.enabled" and "true" are bold and stay in English, as Firefox shows them
    return c('Info').jt`In Firefox, open ${configPage} and set ${preference} to ${value}.`;
};

const getWebRtcUnsupportedMessage = () => (
    <>
        <p className="m-0">
            {c('Info')
                .t`${MEET_APP_NAME} needs WebRTC, which is off or blocked in this browser. Turn it on, turn off extensions that block it, or use another browser.`}
        </p>
        {isFirefox() && <p className="mt-2 mb-0">{getFirefoxPeerConnectionMessage()}</p>}
    </>
);

const joinErrorContents: Record<JoinError, JoinErrorContent> = {
    joinFailed: {
        illustration: warningImg,
        getTitle: () => c('Title').t`Couldn’t join the meeting`,
        getMessage: getSomethingWentWrongMessage,
        actions: 'retryOrClose',
    },
    startFailed: {
        illustration: warningImg,
        getTitle: () => c('Title').t`Couldn’t start the meeting`,
        getMessage: getSomethingWentWrongMessage,
        actions: 'retryOrClose',
    },
    // meet-core reports both an outdated meeting and an outdated client (HTTP 426) with the same error
    meetingOutdated: {
        illustration: warningImg,
        getTitle: () => c('Title').t`Update required`,
        getMessage: () =>
            c('Info')
                .t`This meeting needs the latest version of ${MEET_APP_NAME}. Reload the page and try again. If that doesn’t work, ask the host to end the meeting and start it again.`,
        actions: 'reloadOrClose',
    },
    deviceClock: {
        illustration: warningImg,
        getTitle: () => c('Title').t`Incorrect date and time`,
        getMessage: () => c('Info').t`Set your device’s date and time to update automatically, then try again.`,
        actions: 'close',
    },
    wrongPassword: {
        illustration: warningImg,
        getTitle: () => c('Title').t`Incorrect meeting password`,
        getMessage: () => c('Info').t`Check that you copied the full meeting link and try again.`,
        actions: 'close',
    },
    connectionOffline: {
        illustration: WifiOffIllustration,
        getTitle: () => c('Title').t`You’re offline`,
        getMessage: () => c('Info').t`Check your Wi-Fi or mobile data, then try again.`,
        actions: 'retryOrClose',
    },
    connectionServiceUnreachable: {
        illustration: blockedImg,
        getTitle: () => c('Title').t`Can’t connect to the call`,
        getMessage: () =>
            c('Info').t`A VPN, a firewall or your network may be blocking it, or our service may be busy.`,
        getTips: () => [
            getTurnOffVpnOrProxyTip(),
            c('Info').t`Try another network, like your phone’s hotspot`,
            c('Info').t`Wait a few minutes in case it’s on our side`,
        ],
        actions: 'retryOrClose',
    },
    connectionMediaBlocked: {
        illustration: blockedImg,
        getTitle: () => c('Title').t`Audio and video are blocked`,
        getMessage: () => c('Info').t`A VPN, a browser extension or a work or school network often causes this.`,
        getTips: () => [
            getTurnOffVpnOrProxyTip(),
            c('Info').t`Turn off browser extensions, like ad blockers`,
            c('Info').t`On a work or school network, ask IT to allow ${MEET_APP_NAME} calls`,
        ],
        actions: 'retryOrClose',
    },
    meetingNotAllowed: {
        illustration: blockedImg,
        getTitle: () => c('Title').t`Couldn’t start the meeting`,
        getMessage: () => c('Info').t`The host has another meeting in progress.`,
        actions: 'close',
    },
    meetingLocked: {
        illustration: lockImg,
        getTitle: () => c('Title').t`Meeting locked`,
        getMessage: () => c('Info').t`Ask the host to unlock it so you can join.`,
        actions: 'close',
        getImageSize: () => '7.5rem',
    },
    webRtcUnsupported: {
        illustration: warningImg,
        getTitle: () => c('Title').t`Browser not supported`,
        getMessage: getWebRtcUnsupportedMessage,
        actions: 'close',
        getImageSize: () => (isMobile() ? '3rem' : '5rem'),
    },
};

interface JoinErrorModalProps {
    joinError: JoinError;
    onRetry: () => void;
    onClose: () => void;
}

export const JoinErrorModal = ({ joinError, onRetry, onClose }: JoinErrorModalProps) => {
    const {
        illustration: Illustration,
        getTitle,
        getMessage,
        getTips,
        actions,
        getImageSize,
    } = joinErrorContents[joinError];
    const closeText = c('Action').t`Close`;
    const imageSize = getImageSize?.() ?? '5rem';

    const message = getTips ? (
        <>
            <p className="m-0">{getMessage()}</p>
            <p className="m-0 mt-3 text-left">{c('Info').t`Try these:`}</p>
            <ul className="text-left m-0 mt-1 pl-4">
                {getTips().map((tip) => (
                    <li key={tip}>{tip}</li>
                ))}
            </ul>
        </>
    ) : (
        getMessage()
    );

    const illustrationSize = { '--w-custom': imageSize, '--h-custom': imageSize };
    const icon =
        typeof Illustration === 'string' ? (
            <img className="w-custom h-custom" src={Illustration} alt="" style={illustrationSize} />
        ) : (
            <Illustration className="w-custom h-custom" style={illustrationSize} />
        );

    if (actions === 'close') {
        return (
            <ConfirmationModal
                icon={icon}
                title={getTitle()}
                message={message}
                primaryText={closeText}
                primaryButtonClass="secondary"
                onPrimaryAction={onClose}
                showCloseButton={false}
                onClose={onClose}
            />
        );
    }

    if (actions === 'reloadOrClose') {
        return (
            <ConfirmationModal
                icon={icon}
                title={getTitle()}
                message={message}
                primaryText={c('Action').t`Reload`}
                primaryButtonClass="secondary"
                onPrimaryAction={() => window.location.reload()}
                secondaryText={closeText}
                secondaryButtonClass="tertiary"
                onSecondaryAction={onClose}
                showCloseButton={false}
                onClose={onClose}
            />
        );
    }

    return (
        <ConfirmationModal
            icon={icon}
            title={getTitle()}
            message={message}
            primaryText={c('Action').t`Try again`}
            primaryButtonClass="secondary"
            onPrimaryAction={onRetry}
            secondaryText={closeText}
            secondaryButtonClass="tertiary"
            onSecondaryAction={onClose}
            showCloseButton={false}
            onClose={onClose}
        />
    );
};
