import type { MessageState } from '@proton/mail-message/store/messages/messagesTypes';
import { MIME_TYPES } from '@proton/shared/lib/constants';
import type { Recipient } from '@proton/shared/lib/interfaces/Address';
import type { ContactEmail } from '@proton/shared/lib/interfaces/contacts/Contact';
import type { Attachment } from '@proton/shared/lib/interfaces/mail/Message';
import { MESSAGE_FLAGS } from '@proton/shared/lib/mail/constants';

import { buildMessageMetadata } from '../../../contentSearch/testing/messages';
import { MAX_BODY_CHARS, truncateBody } from '../../../lumo/helpers/messages';
import type { VisibleText } from '../../../lumo/helpers/visibleText';
import {
    MAX_SCAM_CHECK_LINKS,
    MAX_SCAM_CHECK_LINK_HREF_CHARS,
    MAX_SCAM_CHECK_LINK_TEXT_CHARS,
    buildScamCheckInput,
} from './scamCheckInput';

const SENDER: Recipient = { Name: 'Acme Billing', Address: 'billing@acme.example' };

interface MessageOptions {
    sender?: Recipient;
    replyTos?: Recipient[];
    flags?: number;
    attachments?: Attachment[];
}

const buildMessage = ({
    sender = SENDER,
    replyTos = [sender],
    flags = MESSAGE_FLAGS.FLAG_RECEIVED,
    attachments = [],
}: MessageOptions = {}): MessageState => {
    return {
        localID: 'MESSAGE_1',
        data: {
            ...buildMessageMetadata({ ID: 'MESSAGE_1', Subject: 'Invoice 42', Sender: sender, Flags: flags }),
            Header: '',
            ParsedHeaders: {},
            Attachments: attachments,
            MIMEType: MIME_TYPES.DEFAULT,
            ReplyTo: replyTos[0] ?? sender,
            ReplyTos: replyTos,
        },
    };
};

const contact = (Name: string, Email: string, ContactID = `card-${Email}`): ContactEmail => {
    return {
        ID: `contact-${Email}`,
        Email,
        Name,
        Type: [],
        Defaults: 0,
        Order: 0,
        ContactID,
        LabelIDs: [],
        LastUsedTime: 0,
    };
};

const VISIBLE: VisibleText = { text: 'Your invoice is attached.', concealedTextRemoved: false, links: [] };

const build = (message: MessageState, contacts: ContactEmail[] = [], visible: VisibleText = VISIBLE) => {
    return buildScamCheckInput(message, contacts, visible);
};

describe('buildScamCheckInput', () => {
    it('carries the sender, subject and body', () => {
        const input = build(buildMessage());

        expect(input).toMatchObject({
            senderAddress: 'billing@acme.example',
            senderName: 'Acme Billing',
            subject: 'Invoice 42',
            body: 'Your invoice is attached.',
        });
    });

    describe('Reply-To', () => {
        it('lists none when the message has no Reply-To', () => {
            expect(build(buildMessage({ replyTos: [] })).differingReplyTos).toEqual([]);
        });

        it('lists none when the Reply-To is the sender in another case', () => {
            const replyTos = [{ Name: '', Address: 'Billing@ACME.example' }];

            expect(build(buildMessage({ replyTos })).differingReplyTos).toEqual([]);
        });

        it('lists a Reply-To that differs from the sender', () => {
            const replyTos = [{ Name: '', Address: 'payments@acme-billing.example' }];

            expect(build(buildMessage({ replyTos })).differingReplyTos).toEqual(['payments@acme-billing.example']);
        });
    });

    describe("Proton's flags", () => {
        it('reports none on a plain received message', () => {
            expect(build(buildMessage())).toMatchObject({
                dmarcFailed: false,
                autoFlaggedPhishing: false,
                suspicious: false,
            });
        });

        it.each([
            ['dmarcFailed', MESSAGE_FLAGS.FLAG_DMARC_FAIL],
            ['autoFlaggedPhishing', MESSAGE_FLAGS.FLAG_PHISHING_AUTO],
            ['suspicious', Number(MESSAGE_FLAGS.FLAG_SUSPICIOUS)],
        ])('reports %s from its flag', (field, flag) => {
            const input = build(buildMessage({ flags: MESSAGE_FLAGS.FLAG_RECEIVED + flag }));

            expect(input).toMatchObject({
                dmarcFailed: false,
                autoFlaggedPhishing: false,
                suspicious: false,
                [field]: true,
            });
        });
    });

    describe('contacts', () => {
        it('reports an unknown sender with no name clash', () => {
            const input = build(buildMessage(), [contact('Sam Lee', 'sam@friends.example')]);

            expect(input.senderInContacts).toBe(false);
            expect(input.senderNameMatchesOtherContact).toBe(false);
        });

        it('reports a sender found in the contacts, compared without case', () => {
            const input = build(buildMessage(), [contact('Acme Billing', 'BILLING@acme.example')]);

            expect(input.senderInContacts).toBe(true);
            expect(input.senderNameMatchesOtherContact).toBe(false);
        });

        it('reports a contact who has the display name at another address', () => {
            const sender = { Name: '  sam LEE ', Address: 'sam.lee@freemail.example' };

            const input = build(buildMessage({ sender, replyTos: [] }), [contact('Sam Lee', 'sam@friends.example')]);

            expect(input.senderInContacts).toBe(false);
            expect(input.senderNameMatchesOtherContact).toBe(true);
        });

        it("reports no clash when the sender is another of the same contact's addresses", () => {
            const sender = { Name: 'Alice Martin', Address: 'alice@home.example' };
            const contacts = [
                contact('Alice Martin', 'alice@work.example', 'card-alice'),
                contact('Alice Martin', 'alice@home.example', 'card-alice'),
            ];

            const input = build(buildMessage({ sender, replyTos: [] }), contacts);

            expect(input.senderInContacts).toBe(true);
            expect(input.senderNameMatchesOtherContact).toBe(false);
        });

        it('reports no clash for a sender with no display name', () => {
            const sender = { Name: '', Address: 'noreply@acme.example' };

            const input = build(buildMessage({ sender, replyTos: [] }), [contact('', 'other@acme.example')]);

            expect(input.senderNameMatchesOtherContact).toBe(false);
        });
    });

    describe('links', () => {
        it('lists each visible link once', () => {
            const links = [
                { text: 'Sign in to Acme', href: 'https://acme-login.example/verify' },
                { text: 'Sign in to Acme', href: 'https://acme-login.example/verify' },
                { text: 'Sign in to Acme', href: 'https://acme.example/help' },
            ];

            expect(build(buildMessage(), [], { ...VISIBLE, links }).links).toEqual([
                { text: 'Sign in to Acme', href: 'https://acme-login.example/verify' },
                { text: 'Sign in to Acme', href: 'https://acme.example/help' },
            ]);
        });

        it(`keeps at most ${MAX_SCAM_CHECK_LINKS} links`, () => {
            const visibleLinks = Array.from({ length: MAX_SCAM_CHECK_LINKS + 5 }, (_, index) => {
                return { text: `link ${index}`, href: `https://acme.example/${index}` };
            });

            const { links } = build(buildMessage(), [], { ...VISIBLE, links: visibleLinks });

            expect(links).toHaveLength(MAX_SCAM_CHECK_LINKS);
            expect(links.at(-1)).toEqual({
                text: `link ${MAX_SCAM_CHECK_LINKS - 1}`,
                href: `https://acme.example/${MAX_SCAM_CHECK_LINKS - 1}`,
            });
        });

        it('truncates a long link text and destination, keeping their start', () => {
            const text = 'a'.repeat(MAX_SCAM_CHECK_LINK_TEXT_CHARS + 10);
            const href = `https://acme-login.example/${'b'.repeat(MAX_SCAM_CHECK_LINK_HREF_CHARS)}`;

            const { links } = build(buildMessage(), [], { ...VISIBLE, links: [{ text, href }] });

            expect(links).toEqual([
                {
                    text: truncateBody(text, MAX_SCAM_CHECK_LINK_TEXT_CHARS),
                    href: truncateBody(href, MAX_SCAM_CHECK_LINK_HREF_CHARS),
                },
            ]);
        });
    });

    it('lists each attachment by name and type', () => {
        const attachments: Attachment[] = [
            { ID: 'a1', Name: 'invoice.html', MIMEType: 'text/html' },
            { ID: 'a2', Name: 'statement.pdf', MIMEType: 'application/pdf' },
        ];

        expect(build(buildMessage({ attachments })).attachments).toEqual([
            { name: 'invoice.html', mimeType: 'text/html' },
            { name: 'statement.pdf', mimeType: 'application/pdf' },
        ]);
    });

    it('passes on whether concealed text was removed', () => {
        const input = build(buildMessage(), [], { ...VISIBLE, concealedTextRemoved: true });

        expect(input.concealedTextRemoved).toBe(true);
    });

    it(`truncates a body longer than ${MAX_BODY_CHARS} characters`, () => {
        const text = 'a'.repeat(MAX_BODY_CHARS + 10);

        const { body } = build(buildMessage(), [], { ...VISIBLE, text });

        expect(body).toBe(truncateBody(text));
    });
});
