//
// PassXPCHandler.swift
// Proton Pass - Created on 28/04/2026.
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

import Core
import Foundation
import os.log

private let log = OSLog(subsystem: "me.proton.pass.electron", category: "xpc-service")

final class PassXPCHandler: NSObject, PassXPCServiceProtocol {
    private let service: PassXPCServiceDelegate
    private weak var connection: NSXPCConnection?
    private let role: PeerRole

    init(service: PassXPCServiceDelegate, connection: NSXPCConnection, role: PeerRole) {
        self.service = service
        self.connection = connection
        self.role = role
    }

    /// Host-only methods must not be callable by the extension and vice versa
    private func allowed(_ expected: PeerRole, _ method: StaticString = #function) -> Bool {
        guard role == expected else {
            os_log("Rejected %{public}@ from %{public}@", log: log, type: .error, "\(method)", role.rawValue)
            connection?.invalidate()
            return false
        }
        return true
    }

    func registerHost(withReply reply: () -> Void) {
        guard allowed(.host) else { return }
        os_log("registerHost called", log: log, type: .info)
        if let connection {
            service.registerHost(connection)
        }
        reply()
    }

    func notifyHostState(isUnlocked: Bool, passkeysDisabled: Bool) {
        guard allowed(.host) else { return }
        os_log("notifyHostState(isUnlocked=%{public}@ passkeysDisabled=%{public}@)",
               log: log,
               type: .info,
               isUnlocked ? "true" : "false",
               passkeysDisabled ? "true" : "false")
        service.setHostState(isUnlocked: isUnlocked, passkeysDisabled: passkeysDisabled, from: connection)
    }

    func getHostState(withReply reply: (Bool, Bool, Bool) -> Void) {
        guard allowed(.autofillExtension) else {
            reply(false, false, false)
            return
        }
        let (isRunning, isUnlocked, passkeysDisabled) = service.state
        os_log("getHostState -> isRunning=%{public}@ isUnlocked=%{public}@ passkeysDisabled=%{public}@",
               log: log,
               type: .info,
               isRunning ? "true" : "false",
               isUnlocked ? "true" : "false",
               passkeysDisabled ? "true" : "false")
        reply(isRunning, isUnlocked, passkeysDisabled)
    }

    func requestItems(withReply reply: @escaping (String?) -> Void) {
        guard allowed(.autofillExtension) else {
            reply(nil)
            return
        }
        guard let proxy = service.electronProxy() else {
            reply(nil)
            return
        }
        let requestId = UUID().uuidString
        service.storePendingReply(requestId, reply: reply)
        proxy.onItemsRequested(requestId: requestId)
    }

    func deliverItems(requestId: String, itemsJson: String?) {
        guard allowed(.host) else { return }
        service.completePendingReply(requestId, payload: itemsJson)
    }

    func requestCredentials(shareId: String,
                            itemId: String,
                            withReply reply: @escaping (String?) -> Void) {
        guard allowed(.autofillExtension) else {
            reply(nil)
            return
        }
        guard let proxy = service.electronProxy() else {
            reply(nil)
            return
        }
        let requestId = UUID().uuidString
        service.storePendingReply(requestId, reply: reply)
        proxy.onCredentialsRequested(requestId: requestId, shareId: shareId, itemId: itemId)
    }

    func deliverCredentials(_ requestId: String, credentialsJson: String?) {
        guard allowed(.host) else { return }
        service.completePendingReply(requestId, payload: credentialsJson)
    }

    func requestItemIcon(shareId: String, itemId: String, withReply reply: @escaping (String?) -> Void) {
        guard allowed(.autofillExtension) else {
            reply(nil)
            return
        }
        guard let proxy = service.electronProxy() else {
            reply(nil)
            return
        }
        let requestId = UUID().uuidString
        service.storePendingReply(requestId, reply: reply)
        proxy.onItemIconRequested(requestId: requestId, shareId: shareId, itemId: itemId)
    }

    func deliverItemIcon(requestId: String, iconDataURL: String?) {
        guard allowed(.host) else { return }
        service.completePendingReply(requestId, payload: iconDataURL)
    }

    func notifyItemAutofilled(shareId: String, itemId: String, url: String?) {
        guard allowed(.autofillExtension) else { return }
        guard let proxy = service.electronProxy() else { return }
        let requestId = UUID().uuidString
        proxy.onItemAutofilled(requestId: requestId, shareId: shareId, itemId: itemId, url: url)
    }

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
                              withReply reply: @escaping (Bool) -> Void) {
        guard allowed(.autofillExtension) else {
            reply(false)
            return
        }
        guard let proxy = service.electronProxy() else {
            reply(false)
            return
        }
        let requestId = UUID().uuidString
        service.storePendingBoolReply(requestId, reply: reply)
        proxy.onPasskeyCreated(requestId: requestId,
                               shareId: shareId,
                               itemId: itemId,
                               keyId: keyId,
                               content: content,
                               domain: domain,
                               rpId: rpId,
                               rpName: rpName,
                               userName: userName,
                               userDisplayName: userDisplayName,
                               userId: userId,
                               credentialId: credentialId,
                               userHandle: userHandle)
    }

    func deliverPasskeyCreationResult(requestId: String, handled: Bool) {
        guard allowed(.host) else { return }
        service.completePendingBoolReply(requestId, payload: handled)
    }
}
