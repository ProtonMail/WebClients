//
// AutoFillError.swift
// Proton Pass - Created on 25/09/2025.
// Copyright (c) 2025 Proton Technologies AG
//
// This file is part of Proton Pass.
//
// Proton Pass is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.
//
// Proton Pass is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
// GNU General Public License for more details.
//
// You should have received a copy of the GNU General Public License
// along with Proton Pass. If not, see https://www.gnu.org/licenses/.

import Foundation
import Macro

enum AutoFillError: LocalizedError, CustomDebugStringConvertible {
    case delegateNotSet
    case canNotCompletePasskeyRegistration
    case unknownCredentialRequest
    case itemNotFound(String)
    case notLoginItem(String)
    case loginHasNoTotp(String)
    case noMatchedPasskey(combinedId: String,
                          relyingPartyId: String,
                          userName: String)
    case xpcProtocolCastFailed
    case notUTF8String(String)
    case unknownCombinedId(String)
    case credentialsNotFound(shareId: String, itemId: String)
    case failedToParseBase64ImageUrl(shareId: String, itemId: String)
    case passkeyNotFound(String)
    case passkeysDisabled
    case hostLocked

    var debugDescription: String {
        switch self {
        case .delegateNotSet:
            "Delegate not set"

        case .canNotCompletePasskeyRegistration:
            "Can not complete passkey registration"

        case .unknownCredentialRequest:
            "Unknown credential request"

        case let .itemNotFound(combinedId):
            "Item not found for combined ID \(combinedId)"

        case let .notLoginItem(combinedId):
            "Not login item for combined ID \(combinedId)"

        case let .loginHasNoTotp(combinedId):
            "Login item has no TOTP URI for combined ID \(combinedId)"

        case let .noMatchedPasskey(combinedId, relyingPartyId, userName):
            "No passkey combined ID \(combinedId), relying party ID \(relyingPartyId), username \(userName)"

        case .xpcProtocolCastFailed:
            "XPC protocol cast failed"

        case let .notUTF8String(functionName):
            "Not UTF8 string (\(functionName))"

        case let .unknownCombinedId(id):
            "Unknown combined ID \(id)"

        case let .credentialsNotFound(shareId, itemId):
            "Credentials not found shareID \(shareId), itemID \(itemId)"

        case let .failedToParseBase64ImageUrl(shareId, itemId):
            "Failed to parse Base 64 image URL for shareID \(shareId), itemID \(itemId)"

        case let .passkeyNotFound(keyId):
            "Passkey not found \(keyId)"

        case .passkeysDisabled:
            "Passkeys disabled by organization policy"

        case .hostLocked:
            "Host app locked"
        }
    }

    /// Read by `localizedDescription`. Only user-facing errors are localized, the others show the debug message
    var errorDescription: String? {
        switch self {
        case .passkeysDisabled:
            #localized("Your organization does not allow saving passkeys.", bundle: .module)

        default:
            debugDescription
        }
    }
}
