//
// AutoFillAction.swift
// Proton Pass - Created on 09/04/2026.
// Copyright (c) 2026 Proton Technologies AG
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

import AuthenticationServices
import Core

struct ListTelemetry {
    let origin: NativeAutofillTelemetryEvent.Origin
    let isSearchUsed: Bool
}

enum AutoFillAction {
    case cancel
    case autofillPassword(LoginUiModel, associatedUrl: String?, ListTelemetry)
    case authenticatePasskey(LoginUiModel, PasskeyUiModel, ASPasskeyCredentialRequestParameters, ListTelemetry)
    case registerPasskey(LoginUiModel, any ASCredentialRequest)

    var credentialType: NativeAutofillTelemetryEvent.CredentialType? {
        switch self {
        case .autofillPassword:
            .password

        case .authenticatePasskey, .registerPasskey:
            .passkey

        case .cancel:
            nil
        }
    }

    var listTelemetry: ListTelemetry? {
        switch self {
        case let .authenticatePasskey(_, _, _, telemetry),
             let .autofillPassword(_, _, telemetry):
            telemetry

        case .cancel, .registerPasskey:
            nil
        }
    }
}
