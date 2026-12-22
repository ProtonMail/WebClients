import { useEffect, useRef, useState } from 'react';

import { c } from 'ttag';

import { useContactEmails } from '@proton/account/contactEmails/hooks';
import { useApi } from '@proton/app-context/useApi';
import { Button } from '@proton/atoms/Button/Button';
import { TextLoader } from '@proton/atoms/TextLoader/TextLoader';
import type { ModalProps } from '@proton/components/components/modalTwo/Modal';
import ModalTwo from '@proton/components/components/modalTwo/Modal';
import type { MessageState } from '@proton/mail-message/store/messages/messagesTypes';

import { readVisibleText } from '../../../lumo/helpers/visibleText';
import ScamCheckFrame from './ScamCheckFrame';
import ScamCheckIntro from './ScamCheckIntro';
import ScamCheckResults from './ScamCheckResults';
import { runScamCheck } from './runScamCheck';
import { buildScamCheckInput } from './scamCheckInput';
import { canReportPhishing, getFailureSign, getScamCheckFailure, getVerdictSign } from './scamCheckSigns';
import type { ScamCheckResult } from './scamCheckTypes';
import { ScamCheckFailure, ScamCheckScreen } from './scamCheckTypes';

import '@proton/lumo-ui/styles/lumo-ui.scss';

import './ScamCheckModal.scss';

interface Props extends ModalProps {
    message: MessageState;
    onReportPhishing: () => void;
}

const ScamCheckModal = ({ message, onReportPhishing, onClose, ...rest }: Props) => {
    const api = useApi();
    const [contactEmails = [], contactsLoading] = useContactEmails();
    const [screen, setScreen] = useState(ScamCheckScreen.INTRO);
    const [result, setResult] = useState<ScamCheckResult>();
    const [failure, setFailure] = useState(ScamCheckFailure.GENERAL);
    const controllerRef = useRef<AbortController>(undefined);

    useEffect(() => {
        return () => {
            controllerRef.current?.abort();
        };
    }, []);

    const handleClose = () => {
        controllerRef.current?.abort();
        onClose?.();
    };

    const handleCheck = async () => {
        controllerRef.current?.abort();
        const controller = new AbortController();
        controllerRef.current = controller;
        setScreen(ScamCheckScreen.CHECKING);

        try {
            const input = buildScamCheckInput(message, contactEmails, readVisibleText(message));
            setResult(await runScamCheck(api, input, controller.signal));
            setScreen(ScamCheckScreen.RESULTS);
        } catch (error) {
            if (controller.signal.aborted) {
                return;
            }
            setFailure(getScamCheckFailure(error));
            setScreen(ScamCheckScreen.ERROR);
        }
    };

    const closeButton = (
        <Button shape="outline" color="weak" onClick={handleClose}>
            {screen === ScamCheckScreen.RESULTS || screen === ScamCheckScreen.ERROR
                ? c('Action').t`Close`
                : c('Action').t`Cancel`}
        </Button>
    );

    const renderScreen = () => {
        if (screen === ScamCheckScreen.CHECKING) {
            return (
                <ScamCheckFrame tapeMoving bodyTestId="scam-check:checking" footer={closeButton}>
                    <TextLoader className="m-0 mb-2">{c('Lumo safety check').t`Checking this email`}</TextLoader>
                    <p className="m-0 color-weak text-sm">
                        {c('Lumo safety check')
                            .t`This usually takes a few seconds. Closing this window stops the check.`}
                    </p>
                </ScamCheckFrame>
            );
        }

        if (screen === ScamCheckScreen.RESULTS && result) {
            return (
                <ScamCheckFrame
                    sign={getVerdictSign(result.verdict)}
                    footer={
                        <>
                            {closeButton}
                            {canReportPhishing(result.verdict) && (
                                <Button color="norm" onClick={onReportPhishing}>
                                    {c('Action').t`Report phishing`}
                                </Button>
                            )}
                        </>
                    }
                >
                    <ScamCheckResults result={result} />
                </ScamCheckFrame>
            );
        }

        if (screen === ScamCheckScreen.ERROR) {
            const failureSign = getFailureSign(failure);
            return (
                <ScamCheckFrame
                    sign={failureSign}
                    bodyTestId="scam-check:error"
                    footer={
                        <>
                            {closeButton}
                            <Button
                                color="norm"
                                disabled={contactsLoading}
                                onClick={handleCheck}
                                data-testid="scam-check:retry"
                            >
                                {c('Action').t`Try again`}
                            </Button>
                        </>
                    }
                >
                    <p className="mt-0 mb-2 text-lg text-bold">{failureSign.heading}</p>
                    <p className="m-0 color-weak">{failureSign.text}</p>
                </ScamCheckFrame>
            );
        }

        return (
            <ScamCheckFrame
                footer={
                    <>
                        {closeButton}
                        <Button
                            color="norm"
                            disabled={contactsLoading}
                            onClick={handleCheck}
                            data-testid="scam-check:start"
                        >
                            {c('Action').t`Check email`}
                        </Button>
                    </>
                }
            >
                <ScamCheckIntro />
            </ScamCheckFrame>
        );
    };

    return (
        <ModalTwo size="medium" className="lumo-ui" onClose={handleClose} {...rest}>
            {renderScreen()}
        </ModalTwo>
    );
};

export default ScamCheckModal;
