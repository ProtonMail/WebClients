//
// PassXPCProtocols.swift
// Proton Pass - Created on 06/05/2026.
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

import Foundation

public let kXPCServiceName = "me.proton.pass.electron.xpcservice"

private let kTeamID = "2SB5Z68H26"

/// Code-signing requirement for a Proton Pass binary signed with Proton's Developer ID Application
/// certificate, so a binary signed by any other team never satisfies it.
/// Same as the designated requirement `codesign` generates for a Developer ID app (`codesign -d -r- <app>`),
/// see TN3127: https://developer.apple.com/documentation/technotes/tn3127-inside-code-signing-requirements
/// `applicationIdentifier` additionally binds the identity through the provisioning profile.
public func passCodeSigningRequirement(identifier: String, applicationIdentifier: Bool = false) -> String {
    var req = "anchor apple generic"
        + " and certificate 1[field.1.2.840.113635.100.6.2.6] exists" // Developer ID intermediate CA
        + " and certificate leaf[field.1.2.840.113635.100.6.1.13] exists" // Developer ID Application
        + " and certificate leaf[subject.OU] = \"\(kTeamID)\""
        + " and identifier \"\(identifier)\""
    if applicationIdentifier {
        req += " and entitlement[\"com.apple.application-identifier\"] = \"\(kTeamID).\(identifier)\""
    }
    return req
}

/// Shared XPC protocol between the host app (Electron) and the AutoFill extension.
@objc public protocol PassXPCServiceProtocol {
    /// Electron calls once on startup to register itself as the host.
    /// The service watches this connection for invalidation to detect host exit/crash.
    func registerHost(withReply reply: @escaping () -> Void)

    /// Electron calls when the vault locks or unlocks, or when the organization passkey policy changes.
    func notifyHostState(isUnlocked: Bool, passkeysDisabled: Bool)

    /// Extension calls to read current host state.
    func getHostState(withReply reply: @escaping (_ isRunning: Bool,
                                                  _ isUnlocked: Bool,
                                                  _ passkeysDisabled: Bool) -> Void)

    /// Extension asks the host to deliver every login it has.
    /// Blocks until Electron delivers items or the host is unreachable.
    func requestItems(withReply reply: @escaping (String?) -> Void)

    /// Electron calls to deliver items for a pending requestItems call.
    func deliverItems(requestId: String, itemsJson: String?)

    /// Extension asks the host for the secret material of a single login
    /// (password / TOTP URI / passkeys), identified by its share + item IDs.
    /// Blocks until Electron delivers credentials or the host is unreachable.
    func requestCredentials(shareId: String,
                            itemId: String,
                            withReply reply: @escaping (String?) -> Void)

    /// Electron calls to deliver credentials for a pending requestCredentials call.
    func deliverCredentials(_ requestId: String, credentialsJson: String?)

    /// Extension asks the host for the favicon image of a single login item.
    /// Blocks until Electron delivers the icon or the host is unreachable.
    func requestItemIcon(shareId: String, itemId: String, withReply reply: @escaping (String?) -> Void)

    /// Electron calls to deliver an icon data URL for a pending requestItemIcon call.
    func deliverItemIcon(requestId: String, iconDataURL: String?)

    /// Extension calls to notify the host that it successfully autofilled an item.
    /// Fire-and-forget — no reply is expected.
    func notifyItemAutofilled(shareId: String, itemId: String, url: String?)

    /// Extension calls to record a telemetry event, a full JSON telemetry event built by the extension.
    /// Fire-and-forget — no reply is expected.
    func recordTelemetryEvent(_ eventJson: String)

    /// Extension calls to notify the host that a new passkey was created.
    /// Returns whether the host successfully stored the passkey.
    // swiftlint:disable:next function_parameter_count
    func notifyPasskeyCreated(shareId: String,
                              itemId: String,
                              keyId: String,
                              content: String,
                              domain: String,
                              rpId: String,
                              rpName: String,
                              userName: String,
                              userDisplayName: String,
                              userId: String,
                              credentialId: String,
                              userHandle: String,
                              withReply reply: @escaping (Bool) -> Void)

    /// Electron calls to deliver the passkey creation result for a pending notifyPasskeyCreated call.
    func deliverPasskeyCreationResult(requestId: String, handled: Bool)
}

/// Protocol exposed by the Electron process on its XPC connection.
/// The XPC service calls this to forward item requests from the extension to Electron.
@objc public protocol ElectronCallbackProtocol {
    func onItemsRequested(requestId: String)
    func onCredentialsRequested(requestId: String, shareId: String, itemId: String)
    func onItemIconRequested(requestId: String, shareId: String, itemId: String)
    func onItemAutofilled(requestId: String, shareId: String, itemId: String, url: String?)
    func onTelemetryEvent(requestId: String, eventJson: String)
    // swiftlint:disable:next function_parameter_count
    func onPasskeyCreated(requestId: String,
                          shareId: String,
                          itemId: String,
                          keyId: String,
                          content: String,
                          domain: String,
                          rpId: String,
                          rpName: String,
                          userName: String,
                          userDisplayName: String,
                          userId: String,
                          credentialId: String,
                          userHandle: String)
}
