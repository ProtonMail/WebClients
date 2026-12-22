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
import PassRustCore

protocol HandleAutoFillActionUseCase: Sendable {
    func callAsFunction(context: ASCredentialProviderExtensionContext,
                        action: AutoFillAction) async throws
}

struct HandleAutoFillAction: HandleAutoFillActionUseCase {
    let bridge: any HostAppBridgeProtocol
    let resolvePasskeyChallenge: any ResolvePasskeyChallengeUseCase
    let createPasskey: any CreatePasskeyUseCase

    func callAsFunction(context: ASCredentialProviderExtensionContext,
                        action: AutoFillAction) async throws {
        switch action {
        case .cancel:
            context.cancel(reason: .userCanceled)

        case let .autofillPassword(login, associatedUrl, telemetry):
            let association: NativeAutofillTelemetryEvent.AssociationChoice =
                associatedUrl == nil ? .notAssociated : .associated
            try await withCredentials(context: context,
                                      login: login,
                                      telemetry: telemetry,
                                      credentialType: .password,
                                      association: association) { credentials in
                // Best-effort bookkeeping: a failure here must not abort the autofill
                try? await withTimeout(seconds: 3) {
                    try await bridge.notifyItemAutofilled(shareId: login.shareId,
                                                          itemId: login.itemId,
                                                          url: associatedUrl)
                }
                return ASPasswordCredential(user: login.emailOrUsername,
                                            password: credentials.password)
            }

        case let .authenticatePasskey(login, selectedKey, params, telemetry):
            try await withCredentials(context: context,
                                      login: login,
                                      telemetry: telemetry,
                                      credentialType: .passkey,
                                      association: .notApplicable) { credentials in
                guard let passkey = credentials.passkeys.first(where: { $0.keyId == selectedKey.keyId }),
                      let keyData = Data(base64Encoded: passkey.content),
                      let credentialId = Data(base64Encoded: passkey.credentialId) else {
                    throw AutoFillError.passkeyNotFound(selectedKey.keyId)
                }

                var prf: AuthenticatePasskeyPrfIosValues?
                if #available(macOS 15.0, *) {
                    prf = params.extensionInput?.prf?.values(for: credentialId)
                }
                let response = try resolvePasskeyChallenge(relyingPartyIdentifier: params.relyingPartyIdentifier,
                                                           clientDataHash: params.clientDataHash,
                                                           passkey: keyData,
                                                           prf: prf)
                let credential = ASPasskeyAssertionCredential(userHandle: response.userHandle,
                                                              relyingParty: response.relyingParty,
                                                              signature: response.signature,
                                                              clientDataHash: response.clientDataHash,
                                                              authenticatorData: response.authenticatorData,
                                                              credentialID: response.credentialId)
                credential.setPrfOutput(response.prf)
                return credential
            }

        case let .registerPasskey(login, request):
            do {
                let response = try createPasskey(login: login, request: request)
                let createdPasskey = try await bridge.notifyPasskeyCreated(shareId: login.shareId,
                                                                           itemId: login.itemId,
                                                                           passkey: .init(response))
                if createdPasskey {
                    await bridge.recordTelemetry(.passkeyCreationSucceeded)
                    await context.completeRegistrationRequest(using: .init(response))
                } else {
                    await bridge.recordTelemetry(.passkeyCreationFailed(.saveFailed))
                    context.cancel(reason: .failed)
                }
            } catch {
                await bridge.recordTelemetry(.passkeyCreationFailed(.init(error)))
                context.cancel(reason: .failed)
            }
        }
    }
}

private extension HandleAutoFillAction {
    // swiftlint:disable:next function_parameter_count
    func withCredentials(context: ASCredentialProviderExtensionContext,
                         login: LoginUiModel,
                         telemetry: ListTelemetry,
                         credentialType: NativeAutofillTelemetryEvent.CredentialType,
                         association: NativeAutofillTelemetryEvent.AssociationChoice,
                         perform: (BridgedCredentials) async throws
                             -> any ASAuthorizationCredential) async throws {
        let credentials = try await bridge.requestCredentials(combinedId: login.id)
        let authorizationCredential = try await perform(credentials)
        await bridge.recordTelemetry(.fillSucceeded(method: .list,
                                                    origin: telemetry.origin,
                                                    credentialType: credentialType,
                                                    matched: login.matched,
                                                    association: login.matched ? .notApplicable : association,
                                                    hasAdvancedUrlRule: credentials.hasAdvancedUrlRule,
                                                    searchUsed: telemetry.isSearchUsed))
        await context.perform(request: .autoFill(authorizationCredential))
    }
}

private extension ASPasskeyRegistrationCredential {
    convenience init(_ response: CreatePasskeyResponse) {
        let relyingParty = response.rpId ?? response.rpName
        if #available(macOS 15.0, *) {
            self.init(relyingParty: relyingParty,
                      clientDataHash: response.clientDataHash,
                      credentialID: response.credentialId,
                      attestationObject: response.attestationObject,
                      extensionOutput: .init(prf: response.prf?.registrationOutput))
        } else {
            self.init(relyingParty: relyingParty,
                      clientDataHash: response.clientDataHash,
                      credentialID: response.credentialId,
                      attestationObject: response.attestationObject)
        }
    }
}

private extension Core.Passkey {
    init(_ response: CreatePasskeyResponse) {
        self.init(keyId: response.keyId,
                  content: response.passkey.base64EncodedString(),
                  domain: response.domain,
                  rpId: response.rpId ?? "",
                  rpName: response.rpName,
                  userName: response.userName,
                  userDisplayName: response.userDisplayName,
                  userId: response.userId.base64EncodedString(),
                  credentialId: response.credentialId.base64EncodedString(),
                  userHandle: response.userHandle?.base64EncodedString() ?? "")
    }
}
