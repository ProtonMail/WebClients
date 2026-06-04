//
// HandleAutoFillAction.swift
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
//

@preconcurrency import AuthenticationServices
import Core
import Foundation

protocol HandleAutoFillActionUseCase: Sendable {
    func callAsFunction(context: ASCredentialProviderExtensionContext,
                        action: AutoFillAction) async throws
}

struct HandleAutoFillAction: HandleAutoFillActionUseCase {
    let bridge: any HostAppBridgeProtocol
    let resolvePasskeyChallenge: any ResolvePasskeyChallengeUseCase

    func callAsFunction(context: ASCredentialProviderExtensionContext,
                        action: AutoFillAction) async throws {
        switch action {
        case .cancel:
            context.cancel(reason: .userCanceled)

        case let .autofillPassword(login, associatedUrl):
            try await withCredentials(context: context, login: login) { credentials in
                try await withTimeout(seconds: 3) {
                    try await bridge.notifyItemAutofilled(shareId: login.shareId,
                                                          itemId: login.itemId,
                                                          url: associatedUrl)
                }
                return ASPasswordCredential(user: login.emailOrUsername,
                                            password: credentials.password)
            }

        case let .authenticatePasskey(login, selectedKey, params):
            try await withCredentials(context: context, login: login) { credentials in
                guard let passkey = credentials.passkeys.first(where: { $0.keyId == selectedKey.keyId }),
                      let keyData = Data(base64Encoded: passkey.content) else {
                    throw AutoFillError.passkeyNotFound(selectedKey.keyId)
                }

                let response = try resolvePasskeyChallenge(relyingPartyIdentifier: params.relyingPartyIdentifier,
                                                           clientDataHash: params.clientDataHash,
                                                           passkey: keyData)
                return ASPasskeyAssertionCredential(userHandle: response.userHandle,
                                                    relyingParty: response.relyingParty,
                                                    signature: response.signature,
                                                    clientDataHash: response.clientDataHash,
                                                    authenticatorData: response.authenticatorData,
                                                    credentialID: response.credentialId)
            }

        case .registerPasskey:
            // TODO: generate passkey from registration challenge and return ASPasskeyRegistrationCredential
            context.cancel(reason: .failed)
        }
    }
}

private extension HandleAutoFillAction {
    func credential(for login: LoginUiModel) async throws -> ASPasswordCredential {
        let credentials = try await bridge.requestCredentials(combinedId: login.id)
        return ASPasswordCredential(user: login.emailOrUsername, password: credentials.password)
    }

    func withCredentials(context: ASCredentialProviderExtensionContext,
                         login: LoginUiModel,
                         perform: (BridgedCredentials) async throws
                             -> any ASAuthorizationCredential) async throws {
        let credentials = try await bridge.requestCredentials(combinedId: login.id)
        let authorizationCredential = try await perform(credentials)
        await context.perform(request: .autoFill(authorizationCredential))
    }
}
