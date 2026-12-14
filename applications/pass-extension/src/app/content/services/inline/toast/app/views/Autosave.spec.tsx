import type { FC, ReactNode } from 'react';
import { forwardRef, useEffect } from 'react';

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { FormikContextType } from 'formik';

import type { AutosaveTelemetryDimensions } from '@proton/pass/types/data/telemetry';
import { NO_PAGE_CONTEXT_TELEMETRY_DIMENSIONS, TelemetryEventName } from '@proton/pass/types/data/telemetry';
import type { AutosaveFormValues, AutosavePayload } from '@proton/pass/types/worker/autosave';
import { AutosaveMode } from '@proton/pass/types/worker/autosave';

import { MockIFrameApp } from '../../../../../../../lib/components/Settings/debug/MockIFrameApp';
import { InlineToastAction } from '../../../../../constants.runtime';
import { Autosave } from './Autosave';

vi.mock('@proton/app-context/useNotifications', () => ({
    useNotifications: () => ({ createNotification: vi.fn() }),
}));

const onTelemetry = vi.hoisted(() => vi.fn());

vi.mock('@proton/pass/components/Core/PassCoreProvider', () => ({
    usePassCore: () => ({ onTelemetry }),
}));

vi.mock('@proton/pass/hooks/useTelemetryEvent', () => ({
    useTelemetryEvent: () => () => {},
}));

let autosaveForm: FormikContextType<AutosaveFormValues> | null = null;

vi.mock('../../../../../../../lib/components/Inline/AutosaveVaultPicker', () => ({
    AutosaveVaultPicker: ({ form }: { form: FormikContextType<AutosaveFormValues> }) => {
        autosaveForm = form;

        useEffect(() => {
            if (!form.values.shareId) {
                void form.setFieldValue('shareId', 'user-vault');
            }
        }, [form]);

        return null;
    },
}));

vi.mock('../../../../../../../lib/message/send-message', () => ({
    contentScriptMessage: <T extends { type: string }>(message: T) => message,
    sendMessage: Object.assign(
        vi.fn(async () => ({ type: 'success' as const })),
        {
            on: vi.fn(),
            onSuccess: vi.fn(),
        }
    ),
}));

vi.mock('../components/AutosaveSelect', () => ({
    AutosaveSelect: () => null,
}));

vi.mock('../components/AutosaveForm', () => ({
    AutosaveForm: ({ form }: { form: FormikContextType<AutosaveFormValues> }) => (
        <input
            aria-label="Title"
            name="name"
            value={form.values.name}
            onChange={(event) => {
                form.setFieldValue('name', event.target.value).catch(() => {});
            }}
        />
    ),
}));

vi.mock('../components/ToastHeader', () => {
    const ToastHeader = forwardRef<
        HTMLDivElement,
        { title?: ReactNode; children?: ReactNode; extra?: ReactNode; onClose?: () => void }
    >(({ title, children, extra, onClose }, ref) => (
        <div ref={ref}>
            {title}
            {children}
            {extra}
            <button onClick={onClose}>Close</button>
        </div>
    ));
    ToastHeader.displayName = 'ToastHeader';

    return { ToastHeader };
});

type AutosaveNewPayload = Extract<AutosavePayload, { type: AutosaveMode.NEW }>;

const promptTelemetry: AutosaveTelemetryDimensions = {
    ...NO_PAGE_CONTEXT_TELEMETRY_DIMENSIONS,
    mode: 'new',
    trigger: 'submit',
    firstDisplay: '1',
};

const dismissedEvents = () =>
    onTelemetry.mock.calls.filter(([event]) => event === TelemetryEventName.AutosaveDismissed);

const createPayload = (overrides: Partial<AutosaveNewPayload> = {}): AutosaveNewPayload => ({
    submittedAt: Date.now(),
    type: AutosaveMode.NEW,
    userIdentifier: 'user@test.com',
    password: 'secret',
    isCurrentProtonAccount: false,
    telemetry: promptTelemetry,
    ...overrides,
});

const AutosaveView: FC<{ data: AutosavePayload; domain?: string }> = ({ data, domain }) => (
    <MockIFrameApp width={400} domain={domain}>
        <Autosave action={InlineToastAction.AUTOSAVE} data={data} />
    </MockIFrameApp>
);

describe('Autosave', () => {
    beforeEach(() => {
        autosaveForm = null;
        onTelemetry.mockClear();
    });

    test('closing the prompt sends one dismissed event with the prompt values', async () => {
        render(<AutosaveView data={createPayload()} />);

        fireEvent.click(await screen.findByRole('button', { name: 'Close' }));

        expect(dismissedEvents()).toEqual([
            [TelemetryEventName.AutosaveDismissed, {}, { dismissReason: 'close', ...promptTelemetry }],
        ]);
    });

    test('disabling autosave on the website sends one dismissed event with the prompt values', async () => {
        render(<AutosaveView data={createPayload()} />);

        fireEvent.click(await screen.findByTitle('More options'));
        fireEvent.click(await screen.findByText('Disable autosave on this website'));

        expect(dismissedEvents()).toEqual([
            [TelemetryEventName.AutosaveDismissed, {}, { dismissReason: 'disable', ...promptTelemetry }],
        ]);
    });

    test('prefills the title from the iframe domain when defaultItemName is missing', async () => {
        render(<AutosaveView data={createPayload()} domain="login.example.com" />);

        await waitFor(() => expect(screen.getByLabelText('Title')).toHaveValue('login.example.com'));
    });

    test('prefills the title from defaultItemName when it is set', async () => {
        render(<AutosaveView data={createPayload({ defaultItemName: 'Netflix' })} domain="www.netflix.com" />);

        await waitFor(() => expect(screen.getByLabelText('Title')).toHaveValue('Netflix'));
    });

    test('updates the title when defaultItemName changes and keeps the selected vault', async () => {
        const base = createPayload({ defaultItemName: 'Netflix' });

        const { rerender } = render(<AutosaveView data={base} domain="www.netflix.com" />);

        await waitFor(() => expect(screen.getByLabelText('Title')).toHaveValue('Netflix'));
        await waitFor(() => expect(autosaveForm?.values.shareId).toBe('user-vault'));

        rerender(<AutosaveView data={{ ...base, defaultItemName: 'Netflix Watch' }} domain="www.netflix.com" />);

        await waitFor(() => expect(screen.getByLabelText('Title')).toHaveValue('Netflix Watch'));
        expect(autosaveForm?.values.shareId).toBe('user-vault');
    });

    test('keeps a user-edited title when defaultItemName changes', async () => {
        const base = createPayload({ defaultItemName: 'Netflix' });

        const { rerender } = render(<AutosaveView data={base} domain="www.netflix.com" />);

        await waitFor(() => expect(screen.getByLabelText('Title')).toHaveValue('Netflix'));

        fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'My Netflix login' } });

        rerender(<AutosaveView data={{ ...base, defaultItemName: 'Netflix Watch' }} domain="www.netflix.com" />);

        await waitFor(() => expect(screen.getByLabelText('Title')).toHaveValue('My Netflix login'));
    });
});
