import { type ReactNode, useEffect, useRef, useState } from 'react';

import { c } from 'ttag';

import { Banner } from '@proton/atoms/Banner/Banner';
import { Href } from '@proton/atoms/Href/Href';
import { Tabs } from '@proton/atoms/Tabs/Tabs';
import { BRAND_NAME } from '@proton/shared/lib/constants';
import { getStaticURL } from '@proton/shared/lib/helpers/url';
import type { Api } from '@proton/shared/lib/interfaces/Api';
import type {
    CaptchaTheme,
    HumanVerificationMethodType,
    OwnershipCache,
    VerificationModel,
} from '@proton/shared/lib/interfaces/HumanVerification';
import { HumanVerificationSteps } from '@proton/shared/lib/interfaces/HumanVerification';

import Captcha from './Captcha';
import CodeMethod from './CodeMethod';
import OwnershipMethod from './OwnershipMethod';
import Text from './Text';
import { getAvailableMethods } from './helper';

import './HumanVerificationModal.scss';

export interface SessionNotificationMethodProps {
    uid: string;
    destinations?: string[];
    onSubmit: (token: string, tokenType: HumanVerificationMethodType) => void;
    onError: (error: unknown) => void;
}

export type RenderSessionNotification = (
    props: Pick<SessionNotificationMethodProps, 'onSubmit' | 'onError'>
) => ReactNode;

interface HumanVerificationFormProps {
    // The api of the session that got challenged, which is not necessarily the one the app provides
    api: Api;
    onSubmit: (token: string, tokenType: HumanVerificationMethodType, verificationModel?: VerificationModel) => void;
    onClose: () => void;
    onLoaded?: (data: OwnershipCache) => void;
    onError?: (error: unknown) => void;
    token: string;
    // Only where users sign in, with the challenged session bound in
    renderSessionNotification?: RenderSessionNotification;
    methods: HumanVerificationMethodType[];
    defaultEmail?: string;
    defaultPhone?: string;
    defaultCountry?: string;
    step: HumanVerificationSteps;
    isEmbedded?: boolean;
    onChangeStep: (step: HumanVerificationSteps) => void;
    theme?: CaptchaTheme;
    verifyApp?: boolean;
}

type SupportedHumanVerificationMethodType = keyof ReturnType<typeof getAvailableMethods>;

const HumanVerificationForm = ({
    api,
    defaultCountry,
    defaultEmail,
    defaultPhone,
    methods,
    token,
    renderSessionNotification,
    theme,
    onSubmit,
    onClose,
    onLoaded,
    onError = onClose,
    step,
    isEmbedded,
    onChangeStep,
    verifyApp,
}: HumanVerificationFormProps) => {
    const allMethods = getAvailableMethods(methods);
    const availableMethods = {
        ...allMethods,
        'session-notification': allMethods['session-notification'] && !!renderSessionNotification,
    };
    const [selectedMethod, setSelectedMethod] = useState<SupportedHumanVerificationMethodType>(() => {
        // Less effort than a code, and only offered when another session can approve.
        if (availableMethods['session-notification']) {
            return 'session-notification';
        }
        const firstAvailableMethod = Object.entries(availableMethods).find(([, available]) => available)?.[0] as
            | SupportedHumanVerificationMethodType
            | undefined;
        return firstAvailableMethod || 'captcha';
    });

    const ownershipCacheRef = useRef<OwnershipCache>({ 'ownership-sms': {}, 'ownership-email': {} });
    const verificationModelCacheRef = useRef<VerificationModel | undefined>(undefined);
    const loadedOnceRef = useRef(false);
    const handleLoaded = () => {
        if (loadedOnceRef.current) {
            return;
        }
        onLoaded?.(ownershipCacheRef.current);
        loadedOnceRef.current = true;
    };

    useEffect(() => {
        // If either the ownership verification method is not selected (captcha or otherwise is selected), or
        // if it is selected and the verification model is available, the `onLoaded` callback is triggered
        // This is specifically intended for the verify app so that there's just a single loading spinner.
        if (selectedMethod === 'captcha' || selectedMethod === 'invite' || selectedMethod === 'session-notification') {
            handleLoaded();
        }
    }, [onLoaded, selectedMethod]);

    const codeMethod = (
        <CodeMethod
            method={selectedMethod === 'sms' ? 'sms' : 'email'}
            defaultCountry={defaultCountry}
            defaultPhone={defaultPhone}
            defaultEmail={defaultEmail}
            api={api}
            onLoaded={handleLoaded}
            step={step}
            onChangeStep={onChangeStep}
            onSubmit={onSubmit}
            isEmbedded={isEmbedded}
            verificationModelCacheRef={verificationModelCacheRef}
        />
    );

    const ownershipMethod = (
        <OwnershipMethod
            token={token}
            method={selectedMethod === 'ownership-sms' ? 'ownership-sms' : 'ownership-email'}
            onLoaded={handleLoaded}
            api={api}
            ownershipCacheRef={ownershipCacheRef}
            onSubmit={onSubmit}
            onClose={onClose}
            step={step}
            onChangeStep={onChangeStep}
            onError={onError}
            verifyApp={verifyApp}
            isEmbedded={isEmbedded}
        />
    );

    const tabs = [
        {
            method: 'session-notification',
            title: c('Human verification method').t`${BRAND_NAME} apps`,
            content: (
                <div className="session-notification-method">{renderSessionNotification?.({ onSubmit, onError })}</div>
            ),
        } as const,
        {
            method: 'captcha',
            title: c('Human verification method').t`CAPTCHA`,
            content: (
                <>
                    <Text>{c('Info').t`To fight spam and abuse, please verify you are human.`}</Text>
                    <Captcha theme={theme} token={token} onSubmit={(token) => onSubmit(token, 'captcha')} />
                </>
            ),
        } as const,
        {
            method: 'email',
            title: c('Human verification method').t`Email`,
            content: codeMethod,
        } as const,
        {
            method: 'sms',
            title: c('Human verification method').t`SMS`,
            content: codeMethod,
        } as const,
        {
            method: 'ownership-email',
            title: c('Human verification method').t`Email`,
            content: ownershipMethod,
        } as const,
        {
            method: 'ownership-sms',
            title: c('Human verification method').t`SMS`,
            content: ownershipMethod,
        } as const,
        {
            method: 'invite',
            title: c('Human verification method').t`Manual`,
            content: (
                <Text>
                    {c('Info')
                        .t`If you are having trouble creating your account, please request an invitation and we will respond within one business day.`}{' '}
                    <Href href={getStaticURL('/support')}>{c('Link').t`Request an invite`}</Href>
                </Text>
            ),
        } as const,
    ].filter(({ method }) => availableMethods[method]);

    const tabIndex = tabs.findIndex((tab) => tab.method === selectedMethod);

    if (tabs.length === 0) {
        return (
            <Banner className="mb-4" variant="danger">{c('Human verification method')
                .t`No verification method available`}</Banner>
        );
    }

    return (
        <>
            {step === HumanVerificationSteps.ENTER_DESTINATION && (
                <Tabs
                    fullWidth
                    tabs={tabs}
                    value={tabIndex}
                    onChange={(idx) => {
                        setSelectedMethod(tabs[idx].method);
                    }}
                />
            )}
            {step !== HumanVerificationSteps.ENTER_DESTINATION && [tabs[tabIndex].content]}
        </>
    );
};
export default HumanVerificationForm;
