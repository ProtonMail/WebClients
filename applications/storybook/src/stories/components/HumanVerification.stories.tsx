import { useMemo, useState } from 'react';

import type { Meta, StoryObj } from '@storybook/react-webpack5';

import SessionApprovalIllustration from '@proton/account-security/sessionVerification/SessionApprovalIllustration';
import SessionNotificationMethod from '@proton/account-security/sessionVerification/SessionNotificationMethod';
import { ApiContext } from '@proton/app-context/apiContext';
import { Button } from '@proton/atoms/Button/Button';
import Modal from '@proton/components/components/modalTwo/Modal';
import ModalContent from '@proton/components/components/modalTwo/ModalContent';
import ModalHeader from '@proton/components/components/modalTwo/ModalHeader';
import HumanVerificationModal from '@proton/components/containers/api/humanVerification/HumanVerificationModal';
import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors';
import { getAbuseURL } from '@proton/shared/lib/helpers/url';
import type { Api } from '@proton/shared/lib/interfaces/Api';
import type { HumanVerificationMethodType } from '@proton/shared/lib/interfaces/HumanVerification';
import noop from '@proton/utils/noop';

/**
 * The device being verified polls `account/v1/session-verifications/<uid>/status` until it is
 * approved. Storybook has no real api, so fake the three outcomes the screen can reach.
 */
type Outcome = 'pending' | 'approved' | 'denied';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Stand-ins for the obfuscated recovery destinations the backend returns. */
const FAKE_EMAIL = 'j*****c@example.com';
const FAKE_PHONE = '+41 78 *** ** 34';

/** Any other code is accepted, so this is how you reach the invalid-code step on purpose. */
const INVALID_CODE = '000000';

/**
 * The ownership methods don't own their copy: the backend composes `ChallengeText` (blank lines
 * and all) and the client renders it verbatim through `text-pre-wrap`. So mirror the backend's
 * exact line structure here, otherwise the story misrepresents how much text lands in the modal.
 * Kept in sync by hand with the HV service — see the `enableOwnershipVerificationDetails` calls.
 */
const getOwnershipChallenge = (method: string) => {
    const abuseUrl = getAbuseURL();
    const line2 = 'To verify it belongs to you, enter the code below.';
    const line4 = `If you keep experiencing problems, please contact us at ${abuseUrl}.`;

    if (method === 'ownership-email') {
        const line1 = `For your security we sent a verification code to ${FAKE_EMAIL}, the recovery email address for this account.`;
        const line3 = `If you don't find the email in your inbox, please check your spam folder.`;

        return {
            ChallengeType: 'login',
            ChallengeText: `${line1}\r\n\r\n${line2}\r\n\r\n${line3}\r\n${line4}`,
            ChallengeDestination: FAKE_EMAIL,
        };
    }

    const line1 = `For your security we sent a verification code to ${FAKE_PHONE}, the recovery phone number for this account.`;

    return {
        ChallengeType: 'login',
        // No spam-folder line for SMS, so this one is two paragraphs shorter than the email variant.
        ChallengeText: `${line1}\r\n\r\n${line2}\r\n\r\n${line4}`,
        ChallengeDestination: FAKE_PHONE,
    };
};

const createFakeApi = ({ outcome, approveAfter }: { outcome: Outcome; approveAfter: number }): Api => {
    const mountedAt = Date.now();

    return async (config: any) => {
        await wait(400);

        const { url, method } = config;

        // Session-notification: the blocked device polling its own status.
        if (url.startsWith('account/v1/session-verifications/') && url.endsWith('/status')) {
            if (outcome === 'denied') {
                throw {
                    status: 422,
                    data: {
                        Code: API_CUSTOM_ERROR_CODES.SESSION_VERIFICATION_EXPIRED,
                        Error: 'This sign-in request is no longer pending',
                    },
                };
            }
            if (outcome === 'pending' || Date.now() - mountedAt < approveAfter) {
                throw {
                    status: 422,
                    data: {
                        Code: API_CUSTOM_ERROR_CODES.SESSION_VERIFICATION_PENDING,
                        Error: 'This sign-in has not been approved yet',
                    },
                };
            }
            return { Code: 1000 } as any;
        }

        // Ownership sms/email: `core/v4/verification/<method>/<token>[/<code>]`.
        if (url.startsWith('core/v4/verification/')) {
            const [, , , ownershipMethod, , code] = url.split('/');

            if (method === 'get') {
                return getOwnershipChallenge(ownershipMethod) as any;
            }
            // No code segment means "(re)send the code", which just succeeds.
            if (code === undefined) {
                return null as any;
            }
            if (code === INVALID_CODE) {
                throw { status: 422, data: { Code: API_CUSTOM_ERROR_CODES.TOKEN_INVALID, Error: 'Invalid code' } };
            }
            return { Token: 'fake-ownership-token' } as any;
        }

        return {} as any;
    };
};

interface StoryArgs {
    outcome: Outcome;
    approveAfter: number;
    methods: HumanVerificationMethodType[];
    destinations: string[];
}

/**
 * Sets of apps the backend might report as able to approve. The client renders these in full, so
 * these presets are how you check the list stays scannable: none (the field isn't live yet), one,
 * the flat per-app set, and the same set grouped by device the way the backend should send it.
 * The web-only set is true today; the ones naming desktop apps bet on what ships.
 */
const DESTINATION_PRESETS: Record<string, string[]> = {
    'None (backend field missing)': [],
    'Web only': ['Proton Mail for web', 'Proton Account for web'],
    'Web + Windows app': ['Proton Mail for web', 'Proton Mail for Windows'],
    'Windows app only': ['Proton Mail for Windows'],
    'All the apps': [
        'Proton Mail for web',
        'Proton Account for web',
        'Proton Calendar for web',
        'Proton Drive for web',
        'Proton Docs for web',
        'Proton VPN settings for web',
        'Proton Mail for Windows',
    ],
};

const meta: Meta<StoryArgs> = {
    title: 'Components/Human Verification',
    tags: ['autodocs'],
    parameters: {
        // This story exists to iterate on the screen's design, so open on the canvas.
        viewMode: 'story',
        previewTabs: { canvas: { hidden: false } },
        docs: {
            description: {
                component:
                    'Human verification screens rendered against a fake api. Use the `outcome` control to move the session-notification method between pending, approved and denied without a backend.',
            },
        },
    },
    args: {
        outcome: 'pending',
        approveAfter: 5000,
        methods: ['session-notification', 'ownership-sms'],
        destinations: 'Web + Windows app' as unknown as string[],
    },
    argTypes: {
        outcome: {
            control: 'radio',
            options: ['pending', 'approved', 'denied'],
            description: 'What the status poll reports back.',
        },
        approveAfter: {
            control: { type: 'number', step: 500 },
            description: 'With outcome "approved", how long the session stays blocked (ms).',
            if: { arg: 'outcome', eq: 'approved' },
        },
        methods: {
            control: 'check',
            options: ['session-notification', 'ownership-email', 'ownership-sms'],
            description: 'Methods the backend offers, which decides the tabs and the default one.',
        },
        destinations: {
            control: 'select',
            options: Object.keys(DESTINATION_PRESETS),
            mapping: DESTINATION_PRESETS,
            description: 'Which apps the backend reports as able to approve.',
        },
    },
};

export default meta;

type Story = StoryObj<StoryArgs>;

/**
 * The session-notification screen inside the real modal chrome, without the surrounding tabs —
 * the tightest loop for iterating on its copy and spacing.
 */
export const SessionNotification: Story = {
    render: ({ outcome, approveAfter, destinations }) => {
        const [completed, setCompleted] = useState<'submitted' | 'errored' | undefined>();
        const api = useMemo(() => createFakeApi({ outcome, approveAfter }), [outcome, approveAfter]);

        return (
            <ApiContext.Provider value={api}>
                <Modal className="human-verification-modal" size="small" open onClose={noop}>
                    <ModalHeader title="Verify it's you" hasClose={false} />
                    <ModalContent>
                        <div className="session-notification-method">
                            <SessionNotificationMethod
                                key={`${outcome}-${approveAfter}`}
                                uid="fake-session-uid"
                                destinations={destinations}
                                onSubmit={() => setCompleted('submitted')}
                                onError={() => setCompleted('errored')}
                            />
                        </div>
                        {completed && (
                            <div className="text-center color-weak text-sm">
                                {completed === 'submitted'
                                    ? 'Approved — the flow would continue here.'
                                    : 'Denied or expired — the flow would abort here.'}
                            </div>
                        )}
                    </ModalContent>
                </Modal>
            </ApiContext.Provider>
        );
    },
};

/**
 * The approve-flow wireframe on its own, at two sizes: large enough to judge the animation, and at
 * the width it would actually get inside the small verification modal.
 */
export const ApprovalIllustration: Story = {
    render: () => (
        <div className="flex flex-column gap-6 items-center">
            <div style={{ inlineSize: '32rem' }}>
                <SessionApprovalIllustration />
            </div>
            <div style={{ inlineSize: '20rem' }}>
                <SessionApprovalIllustration />
            </div>
        </div>
    ),
};

/** The whole modal, so the tabs, header and method switching can be checked together. */
export const FullModal: Story = {
    args: {
        destinations: 'All the apps' as unknown as string[],
    },

    render: ({ outcome, approveAfter, methods, destinations }) => {
        const [open, setOpen] = useState(true);
        const api = useMemo(() => createFakeApi({ outcome, approveAfter }), [outcome, approveAfter]);

        return (
            <div className="text-center">
                <Button onClick={() => setOpen(true)}>Open human verification</Button>
                <ApiContext.Provider value={api}>
                    <HumanVerificationModal
                        key={`${outcome}-${approveAfter}-${methods.join()}`}
                        api={api}
                        open={open}
                        title="Verify it's you"
                        onClose={() => setOpen(false)}
                        token="fake-token"
                        renderSessionNotification={(props) => (
                            <SessionNotificationMethod uid="fake-session-uid" destinations={destinations} {...props} />
                        )}
                        methods={methods}
                        onVerify={async () => ({})}
                        onSuccess={noop}
                        onError={noop}
                    />
                </ApiContext.Provider>
            </div>
        );
    },
};
