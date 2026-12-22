//
// TelemetryEvent.swift
// Proton Pass - Created on 21/12/2026.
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
import Foundation

enum NativeAutofillTelemetryEvent: Sendable {
    enum SelectionMethod: String, Sendable {
        case suggestion
        case list

        var dimension: (String, String) {
            ("nativeAutofillSelectionMethod", rawValue)
        }
    }

    enum Origin: String, Sendable {
        case website
        case app
        case unknown

        var dimension: (String, String) {
            ("nativeAutofillOrigin", rawValue)
        }
    }

    enum CredentialType: String, Sendable {
        case password
        case passkey
        case oneTimeCode = "one_time_code"

        var dimension: (String, String) {
            ("nativeAutofillCredentialType", rawValue)
        }
    }

    enum AssociationChoice: String, Sendable {
        case associated
        case notAssociated = "not_associated"
        case notApplicable = "n/a"

        var dimension: (String, String) {
            ("nativeAutofillAssociationChoice", rawValue)
        }
    }

    enum ListMode: String, Sendable {
        case password
        case passkeyAuthentication = "passkey_authentication"
        case passkeyRegistration = "passkey_registration"

        var dimension: (String, String) {
            ("nativeAutofillListMode", rawValue)
        }
    }

    enum ErrorType: String, Sendable {
        case itemNotFound = "item_not_found"
        case passkeyNotFound = "passkey_not_found"
        case policyBlocked = "policy_blocked"
        case saveFailed = "save_failed"
        case hostUnreachable = "host_unreachable"
        case unknown

        var dimension: (String, String) {
            ("nativeAutofillErrorType", rawValue)
        }
    }

    // swiftlint:disable:next enum_case_associated_values_count
    case fillSucceeded(method: SelectionMethod,
                       origin: Origin,
                       credentialType: CredentialType,
                       matched: Bool,
                       association: AssociationChoice,
                       hasAdvancedUrlRule: Bool,
                       searchUsed: Bool)
    // swiftlint:disable:next enum_case_associated_values_count
    case fillFailed(method: SelectionMethod,
                    origin: Origin,
                    credentialType: CredentialType,
                    error: ErrorType,
                    searchUsed: Bool)
    case listDisplay(mode: ListMode, origin: Origin, hasMatchedItems: Bool)
    case listDismissed(mode: ListMode, origin: Origin, searchUsed: Bool)
    case passkeyCreationSucceeded
    case passkeyCreationFailed(ErrorType)

    var name: String {
        switch self {
        case .fillSucceeded: "native_autofill.fill_succeeded"
        case .fillFailed: "native_autofill.fill_failed"
        case .listDisplay: "native_autofill.list_display"
        case .listDismissed: "native_autofill.list_dismissed"
        case .passkeyCreationSucceeded: "native_autofill.passkey_creation_succeeded"
        case .passkeyCreationFailed: "native_autofill.passkey_creation_failed"
        }
    }

    var dimensions: [String: String] {
        let entries: [(String, String)] = switch self {
        case let .fillSucceeded(method,
                                origin,
                                credentialType,
                                matched,
                                association,
                                hasAdvancedUrlRule,
                                searchUsed):
            [
                method.dimension,
                origin.dimension,
                credentialType.dimension,
                matched.dimension("isNativeAutofillMatched"),
                association.dimension,
                hasAdvancedUrlRule.dimension("hasNativeAutofillAdvancedUrlRule"),
                searchUsed.searchUsedDimension
            ]

        case let .fillFailed(method, origin, credentialType, error, searchUsed):
            [
                method.dimension,
                origin.dimension,
                credentialType.dimension,
                error.dimension,
                searchUsed.searchUsedDimension
            ]

        case let .listDisplay(mode, origin, hasMatchedItems):
            [mode.dimension, origin.dimension, hasMatchedItems.dimension("hasNativeAutofillMatchedItems")]

        case let .listDismissed(mode, origin, searchUsed):
            [mode.dimension, origin.dimension, searchUsed.searchUsedDimension]

        case .passkeyCreationSucceeded:
            []

        case let .passkeyCreationFailed(error):
            [error.dimension]
        }
        return Dictionary(uniqueKeysWithValues: entries)
    }

    /// The full telemetry event, pushed as is by the host
    var json: String? {
        let event: [String: Any] = [
            "MeasurementGroup": "pass.any.user_actions",
            "Event": name,
            "Values": [String: Int](),
            "Dimensions": dimensions
        ]
        guard let data = try? JSONSerialization.data(withJSONObject: event) else { return nil }
        return String(data: data, encoding: .utf8)
    }
}

extension NativeAutofillTelemetryEvent.ErrorType {
    init(_ error: any Error) {
        switch error {
        case AutoFillError.credentialsNotFound, AutoFillError.itemNotFound, AutoFillError.unknownCombinedId:
            self = .itemNotFound

        case AutoFillError.noMatchedPasskey, AutoFillError.passkeyNotFound:
            self = .passkeyNotFound

        case AutoFillError.passkeysDisabled:
            self = .policyBlocked

        case AsyncError.timedOut:
            self = .hostUnreachable

        case let error as ASExtensionError where error.code == .credentialIdentityNotFound:
            self = .itemNotFound

        default:
            self = error.isXPCConnectionError ? .hostUnreachable : .unknown
        }
    }
}

extension NativeAutofillTelemetryEvent.Origin {
    /// Best effort, macOS doesn't say where a request comes from: a URL is a website, a bare domain an app
    init(_ serviceIdentifier: ASCredentialServiceIdentifier?) {
        switch serviceIdentifier?.type {
        case .URL:
            self = .website

        case .domain:
            self = .app

        default:
            self = .unknown
        }
    }
}

extension NativeAutofillTelemetryEvent.CredentialType {
    init(_ request: any ASCredentialRequest) {
        if request is ASPasswordCredentialRequest {
            self = .password
        } else if #available(macOS 15.0, *), request is ASOneTimeCodeCredentialRequest {
            self = .oneTimeCode
        } else {
            self = .passkey
        }
    }
}

private extension Bool {
    func dimension(_ key: String) -> (String, String) {
        (key, self ? "1" : "0")
    }

    var searchUsedDimension: (String, String) {
        dimension("isNativeAutofillSearchUsed")
    }
}
