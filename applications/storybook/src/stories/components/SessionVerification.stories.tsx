import { useMemo, useState } from 'react';

import type { Meta, StoryObj } from '@storybook/react-webpack5';

import SessionVerificationDetails from '@proton/account-security/sessionVerification/SessionVerificationDetails';
import SessionVerificationModal from '@proton/account-security/sessionVerification/SessionVerificationModal';
import type {
    SessionVerificationDetail,
    SessionVerificationRequest,
} from '@proton/account-security/sessionVerification/slice';
import { Button } from '@proton/atoms/Button/Button';
import { SETTINGS_PROTON_SENTINEL_STATE } from '@proton/shared/lib/constants';
import { SETTINGS_LOG_AUTH_STATE } from '@proton/shared/lib/interfaces/UserSettings';

/**
 * The counterpart of the session-notification human-verification method: this is the modal on an
 * already-authenticated session, where the user approves or denies the sign-in attempt.
 */
type Resolution = 'approved' | 'denied' | 'changing password' | 'reviewing sessions';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const fakeAnswer = async ({ latency, failing }: { latency: number; failing: boolean }) => {
    await wait(latency);
    if (failing) {
        throw new Error('Something went wrong');
    }
};

/**
 * The four shapes the sign-in actually arrives in. `Device` is what varies most between them, and
 * it's the item the user recognises themselves by after the app: browser and OS for web sign-ins,
 * the phone model on mobile, and only the OS for desktop apps - no version numbers, which nobody
 * knows about their own browser.
 *
 * How much of this reaches the modal is `logAuth` and `protonSentinel`'s job, not the scenario's -
 * turn both down to see the floor. `toDetails` applies them the way the auth log does before the
 * backend builds `Details`. The mobile-web values are the long ones, which is what decides whether
 * the modal is wide enough.
 *
 * Guesses at the real payloads, worth checking against a live response before trusting the layout.
 */
interface Scenario {
    LocalizedClientName: string;
    Device: string;
    IP: string;
    Location: string;
    InternetProvider: string;
}

const SCENARIOS: Record<string, Scenario> = {
    'Desktop app': {
        LocalizedClientName: 'Proton Mail for Windows',
        Device: 'Windows 11',
        IP: '185.70.42.37',
        Location: 'Zurich, Switzerland',
        InternetProvider: 'Proton AG',
    },
    'Desktop web': {
        LocalizedClientName: 'Proton Mail on web',
        Device: 'Firefox, Windows',
        IP: '185.70.42.37',
        Location: 'Zurich, Switzerland',
        InternetProvider: 'Proton AG',
    },
    'Mobile app': {
        LocalizedClientName: 'Proton Mail for Android',
        Device: 'Samsung Galaxy S24 Ultra',
        IP: '91.196.180.14',
        Location: 'Zurich, Switzerland',
        InternetProvider: 'Swisscom (Schweiz) AG',
    },
    'Mobile web': {
        LocalizedClientName: 'Proton Mail on web',
        Device: 'Safari, iOS',
        IP: '177.32.114.203',
        Location: 'Rio de Janeiro, Rio de Janeiro, Brazil',
        InternetProvider: 'Telefonica Brasil S.A. (Vivo Fibra)',
    },
};

interface StoryArgs {
    scenario: Scenario;
    logAuth: SETTINGS_LOG_AUTH_STATE;
    protonSentinel: SETTINGS_PROTON_SENTINEL_STATE;
    signedInSecondsAgo: number;
    latency: number;
    failing: boolean;
}

const toDetails = (
    scenario: Scenario,
    logAuth: SETTINGS_LOG_AUTH_STATE,
    protonSentinel: SETTINGS_PROTON_SENTINEL_STATE
): SessionVerificationDetail[] => {
    const advanced = logAuth === SETTINGS_LOG_AUTH_STATE.ADVANCED;
    const sentinel = protonSentinel === SETTINGS_PROTON_SENTINEL_STATE.ENABLED;

    return [
        sentinel && { Icon: 'device', Title: 'Device', Value: scenario.Device },
        advanced && sentinel && { Icon: 'location', Title: 'Location', Value: scenario.Location },
        advanced && sentinel && { Icon: 'isp', Title: 'ISP', Value: scenario.InternetProvider },
        advanced && { Icon: 'ip', Title: 'IP', Value: scenario.IP },
    ].filter((detail): detail is SessionVerificationDetail => !!detail);
};

const useRequest = (
    { scenario, signedInSecondsAgo }: StoryArgs,
    logAuth: SETTINGS_LOG_AUTH_STATE,
    protonSentinel: SETTINGS_PROTON_SENTINEL_STATE
): SessionVerificationRequest =>
    useMemo(
        () => ({
            SessionUID: 'fake-session-uid',
            LocalizedClientName: scenario.LocalizedClientName,
            Time: Math.floor(Date.now() / 1000) - signedInSecondsAgo,
            ExpiresAt: Math.floor(Date.now() / 1000) + 15 * 60,
            Details: toDetails(scenario, logAuth, protonSentinel),
        }),
        [scenario, signedInSecondsAgo, logAuth, protonSentinel]
    );

const meta: Meta<StoryArgs> = {
    title: 'Components/Session Verification',
    tags: ['autodocs'],
    parameters: {
        // This story exists to iterate on the modal's design, so open on the canvas.
        viewMode: 'story',
        previewTabs: { canvas: { hidden: false } },
        docs: {
            description: {
                component:
                    'The approve/deny prompt shown on an already-authenticated session when another device asks to sign in, rendered against a fake api. The backend sends the sign-in details already filtered by the same privacy conditions as the security log; here `logAuth` and `protonSentinel` stand in for that filtering, so they decide how many items are left. "No, it wasn\'t me" continues to the blocked step, which is the other screen to iterate on.',
            },
        },
    },
    args: {
        scenario: 'Mobile app' as unknown as Scenario,
        logAuth: SETTINGS_LOG_AUTH_STATE.ADVANCED,
        protonSentinel: SETTINGS_PROTON_SENTINEL_STATE.ENABLED,
        signedInSecondsAgo: 40,
        latency: 800,
        failing: false,
    },
    argTypes: {
        scenario: {
            control: 'select',
            options: Object.keys(SCENARIOS),
            mapping: SCENARIOS,
            description: 'Which kind of sign-in the backend is reporting.',
        },
        logAuth: {
            control: 'radio',
            options: [SETTINGS_LOG_AUTH_STATE.DISABLE, SETTINGS_LOG_AUTH_STATE.BASIC, SETTINGS_LOG_AUTH_STATE.ADVANCED],
            // The control renders enum values, so label them the way the settings screen does.
            labels: {
                [SETTINGS_LOG_AUTH_STATE.DISABLE]: 'Events off',
                [SETTINGS_LOG_AUTH_STATE.BASIC]: 'Basic events',
                [SETTINGS_LOG_AUTH_STATE.ADVANCED]: 'Detailed events',
            },
            description: 'The account monitor setting: detailed events gate IP, location and ISP.',
        },
        protonSentinel: {
            control: 'radio',
            options: [SETTINGS_PROTON_SENTINEL_STATE.DISABLED, SETTINGS_PROTON_SENTINEL_STATE.ENABLED],
            labels: {
                [SETTINGS_PROTON_SENTINEL_STATE.DISABLED]: 'Sentinel off',
                [SETTINGS_PROTON_SENTINEL_STATE.ENABLED]: 'Sentinel on',
            },
            description: 'Proton Sentinel gates device, location and ISP.',
        },
        signedInSecondsAgo: {
            control: { type: 'number', step: 30 },
            description: 'How long ago the sign-in was, which the Time item formats.',
        },
        latency: {
            control: { type: 'number', step: 200 },
            description: 'How long the approve/deny call takes (ms), to judge the button spinners.',
        },
        failing: {
            control: 'boolean',
            description: 'Make the call fail, so the modal stays open with the buttons re-enabled.',
        },
    },
};

export default meta;

type Story = StoryObj<StoryArgs>;

export const Default: Story = {
    render: (args) => {
        const { latency, failing, logAuth, protonSentinel } = args;
        const [open, setOpen] = useState(true);
        const [resolution, setResolution] = useState<Resolution>();
        const request = useRequest(args, logAuth, protonSentinel);

        return (
            <div className="text-center">
                <Button
                    onClick={() => {
                        setResolution(undefined);
                        setOpen(true);
                    }}
                >
                    Open session verification
                </Button>
                {resolution && (
                    <div className="mt-4 color-weak text-sm">
                        {
                            {
                                approved: 'Approved — the signing-in device gets unblocked, and the banner is gone.',
                                denied: 'Denied — the signing-in device stays blocked, and the banner is gone.',
                                'changing password': 'The password settings would open here.',
                                'reviewing sessions': 'The session list in account settings would open here.',
                            }[resolution]
                        }
                    </div>
                )}
                <SessionVerificationModal
                    open={open}
                    onClose={() => setOpen(false)}
                    request={request}
                    isPending
                    onApprove={async () => {
                        await fakeAnswer({ latency, failing });
                        setResolution('approved');
                    }}
                    onDeny={async () => {
                        await fakeAnswer({ latency, failing });
                        setResolution('denied');
                    }}
                    onReviewSessions={() => setResolution('reviewing sessions')}
                    onChangePassword={() => setResolution('changing password')}
                />
            </div>
        );
    },
};

const TierDetails = ({
    args,
    logAuth,
    protonSentinel,
}: {
    args: StoryArgs;
    logAuth: SETTINGS_LOG_AUTH_STATE;
    protonSentinel: SETTINGS_PROTON_SENTINEL_STATE;
}) => <SessionVerificationDetails request={useRequest(args, logAuth, protonSentinel)} />;

/**
 * The details card on its own, at the width it gets inside the modal — the tightest loop for
 * iterating on the items, and the quickest way to compare the four privacy tiers at once.
 */
export const Details: Story = {
    render: (args) => {
        const tiers = [
            { logAuth: SETTINGS_LOG_AUTH_STATE.ADVANCED, protonSentinel: SETTINGS_PROTON_SENTINEL_STATE.ENABLED },
            { logAuth: SETTINGS_LOG_AUTH_STATE.ADVANCED, protonSentinel: SETTINGS_PROTON_SENTINEL_STATE.DISABLED },
            { logAuth: SETTINGS_LOG_AUTH_STATE.BASIC, protonSentinel: SETTINGS_PROTON_SENTINEL_STATE.ENABLED },
            { logAuth: SETTINGS_LOG_AUTH_STATE.BASIC, protonSentinel: SETTINGS_PROTON_SENTINEL_STATE.DISABLED },
        ];

        return (
            <div className="flex flex-column gap-6 items-center">
                {/* 27rem: the medium modal is 30rem wide, less its content padding. */}
                {tiers.map(({ logAuth, protonSentinel }) => (
                    <div key={`${logAuth}-${protonSentinel}`} className="w-custom" style={{ '--w-custom': '27rem' }}>
                        <div className="color-weak text-sm mb-1">
                            {SETTINGS_LOG_AUTH_STATE[logAuth]} + Sentinel{' '}
                            {protonSentinel === SETTINGS_PROTON_SENTINEL_STATE.ENABLED ? 'on' : 'off'}
                        </div>
                        <TierDetails args={args} logAuth={logAuth} protonSentinel={protonSentinel} />
                    </div>
                ))}
            </div>
        );
    },
};
