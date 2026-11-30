import { act, fireEvent, screen } from '@testing-library/react';
import { vi } from 'vitest';

import { ApiImporterError, ApiImporterState } from '../../../api/api.interface';
import { ImportType } from '../../../interface';
import { easySwitchRender } from '../../../tests/render';
import ImporterRowStatus from './ImporterRowStatus';

describe('ReportRowStatus', () => {
    describe('paused reason', () => {
        // The tooltip opens after a delay: advance fake timers instead of waiting for it
        beforeEach(() => {
            vi.useFakeTimers();
        });

        afterEach(() => {
            vi.useRealTimers();
        });

        it.each([
            [
                ImportType.DRIVE,
                ApiImporterError.ERROR_CODE_QUOTA_LIMIT,
                'quota_Error',
                'Your Proton Drive storage is full. Upgrade to finish your import.',
            ],
            [
                ImportType.DRIVE,
                ApiImporterError.ERROR_CODE_QUOTA_SAFETY_MARGIN,
                'quota_margin_Error',
                'Paused to leave room for new emails. Your storage is almost full. You can resume it anyway.',
            ],
            [ImportType.DRIVE, ApiImporterError.ERROR_CODE_IMAP_CONNECTION, 'IMAP_Error', 'Account is disconnected'],
            [ImportType.DRIVE, undefined, 'paused', 'Resume or cancel your import'],
            [
                ImportType.MAIL,
                ApiImporterError.ERROR_CODE_QUOTA_LIMIT,
                'quota_Error',
                'Your Proton Mail inbox is almost full',
            ],
            [ImportType.MAIL, ApiImporterError.ERROR_CODE_IMAP_CONNECTION, 'IMAP_Error', 'Account is disconnected'],
        ])('explains a paused %s import with error code %s', (product, errorCode, testId, reason) => {
            easySwitchRender(
                <ImporterRowStatus product={product} state={ApiImporterState.PAUSED} errorCode={errorCode} />
            );
            screen.getByText('Paused');

            // React listens to mouseover for onMouseEnter
            fireEvent.mouseOver(screen.getByTestId(`ImporterRowStatus:${testId}`));
            act(() => {
                vi.advanceTimersByTime(1000);
            });

            expect(screen.getByText(reason)).toBeInTheDocument();
        });
    });

    it('Should display PAUSED status%', () => {
        easySwitchRender(
            <ImporterRowStatus product={ImportType.MAIL} state={ApiImporterState.PAUSED} errorCode={undefined} />
        );
        screen.getByText('Paused');
    });
    it('Should display PAUSED status', () => {
        easySwitchRender(
            <ImporterRowStatus product={ImportType.MAIL} state={ApiImporterState.PAUSED} errorCode={undefined} />
        );
        screen.getByText('Paused');
    });

    it('Should display QUEUED status', () => {
        easySwitchRender(
            <ImporterRowStatus product={ImportType.MAIL} state={ApiImporterState.QUEUED} errorCode={undefined} />
        );
        screen.getByText('In progress...');
    });

    it('Should display CANCELED status', () => {
        easySwitchRender(
            <ImporterRowStatus product={ImportType.MAIL} state={ApiImporterState.CANCELED} errorCode={undefined} />
        );
        screen.getByText('Canceling...');
    });

    it('Should display DELAYED status', () => {
        easySwitchRender(
            <ImporterRowStatus product={ImportType.MAIL} state={ApiImporterState.DELAYED} errorCode={undefined} />
        );
        screen.getByText('Delayed');
    });

    it.each([ApiImporterState.DONE, ApiImporterState.FAILED])('Should display %s as in progress', (state) => {
        easySwitchRender(<ImporterRowStatus product={ImportType.MAIL} state={state} errorCode={undefined} />);
        screen.getByText('In progress...');
    });
});
