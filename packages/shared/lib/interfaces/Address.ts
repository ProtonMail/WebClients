import type {
    ADDRESS_FLAGS,
    ADDRESS_RECEIVE,
    ADDRESS_SEND,
    ADDRESS_STATUS,
    ADDRESS_TYPE,
    EVENT_ACTIONS,
} from '../constants';
import type { AddressKey } from './Key';
import type { ActiveSignedKeyList, SignedKeyList } from './SignedKeyList';

export enum AddressConfirmationState {
    CONFIRMATION_NOT_CONFIRMED = 0,
    CONFIRMATION_CONFIRMED = 1,
    CONFIRMATION_INVALID = 2,
}

/** Provider backing a BYOE address, as returned by the backend. */
export enum AddressByoeProvider {
    GOOGLE = 1,
    OUTLOOK = 2,
}

export interface Address {
    CatchAll: boolean;
    DisplayName: string;
    DomainID: string;
    Email: string;
    HasKeys: number;
    ID: string;
    Keys: AddressKey[];
    SignedKeyList: ActiveSignedKeyList | null;
    Order: number;
    Priority: number;
    Receive: ADDRESS_RECEIVE;
    Send: ADDRESS_SEND;
    Signature: string;
    Status: ADDRESS_STATUS;
    Type: ADDRESS_TYPE;
    Flags?: ADDRESS_FLAGS;
    /** `null` for any address that is not BYOE. Absent on older payloads. */
    ByoeProvider?: AddressByoeProvider | null;
    ProtonMX: boolean;
    ConfirmationState: AddressConfirmationState;
    Permissions: number;
}

export type DomainAddress = Omit<Address, 'SignedKeyList' | 'Keys'>;

export interface AddressKeyPayload {
    AddressID: string;
    PrivateKey: string;
    SignedKeyList: SignedKeyList;
}

export interface AddressKeyPayloadV2 {
    AddressID: string;
    Token: string;
    Signature: string;
    PrivateKey: string;
    SignedKeyList: SignedKeyList;
}

export interface Recipient {
    Name: string;
    Address: string;
    ContactID?: string;
    Group?: string;
    BimiSelector?: string | null;
    DisplaySenderImage?: number;
    IsProton?: number;
    IsSimpleLogin?: number;
}

export interface AddressEvent {
    ID: string;
    Action: EVENT_ACTIONS;
    Address?: Address;
}
