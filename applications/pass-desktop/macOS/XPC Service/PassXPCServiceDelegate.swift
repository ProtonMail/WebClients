//
// PassXPCServiceDelegate.swift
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
import Security

private let log = OSLog(subsystem: "me.proton.pass.electron", category: "xpc-peer")

/// How long a request forwarded to Electron may stay unanswered before the extension gets an empty reply
private let kPendingReplyTimeout: TimeInterval = 5

private let kAllowedBundleIDs = [
    "me.proton.pass.electron",
    "me.proton.pass.electron.autofill"
]

private let kPeerCodeSigningRequirement: String = {
    let identifierClause = kAllowedBundleIDs
        .map { "identifier \"\($0)\"" }
        .joined(separator: " or ")
    // Requirement clauses:
    //   anchor apple generic              — certificate chain must terminate at an Apple root
    //                                       (rejects self-signed and non-Apple CA chains)
    //   identifier "…" or identifier "…"  — signed bundle identifier must be the Pass desktop app
    //                                       or the AutoFill extension
    //
    // No explicit team-ID clause: TestFlight and Mac App Store leaf certs are generic
    // (subject `CN=TestFlight Beta Distribution, OU=TESTFLIGHT`) and carry no
    // team-bearing field. Team binding is enforced transitively — Apple's signing
    // services (App Store Connect, TestFlight, Notarization) won't issue these bundle
    // IDs to any other team, so an Apple-anchored binary with these identifiers must
    // belong to Proton.
    let req = "anchor apple generic"
        + " and (\(identifierClause))"
    var parsed: SecRequirement?
    let status = SecRequirementCreateWithString(req as CFString, [], &parsed)
    precondition(status == errSecSuccess,
                 "Malformed peer code-signing requirement (status \(status)): \(req)")
    return req
}()

final class PassXPCServiceDelegate: NSObject, NSXPCListenerDelegate {
    private let queue = DispatchQueue(label: "me.proton.pass.electron.xpcservice.state")
    private var _isRunning = false
    private var _isUnlocked = false
    private var _hostConnectionId: ObjectIdentifier?
    private var _electronProxy: (any ElectronCallbackProtocol)?
    private var _pendingReplies: [String: (String?) -> Void] = [:]
    private var _pendingBoolReplies: [String: (Bool) -> Void] = [:]

    override init() {
        super.init()
        // Force eager validation of the requirement string at startup.
        _ = kPeerCodeSigningRequirement
    }

    var state: (isRunning: Bool, isUnlocked: Bool) {
        queue.sync { (_isRunning, _isUnlocked) }
    }

    func registerHost(_ conn: NSXPCConnection) {
        let connectionId = ObjectIdentifier(conn)
        queue.sync {
            _hostConnectionId = connectionId
            _isRunning = true
            _isUnlocked = false
            _electronProxy = conn.remoteObjectProxy as? any ElectronCallbackProtocol
        }
        conn.invalidationHandler = { [weak self] in
            self?.unregisterHost(connectionId)
        }
    }

    func setUnlocked(_ value: Bool, from conn: NSXPCConnection?) {
        let accepted = queue.sync {
            guard let conn, _hostConnectionId == ObjectIdentifier(conn) else { return false }
            _isUnlocked = value
            return true
        }
        if !accepted {
            os_log("Ignoring unlock state from unregistered connection", log: log, type: .error)
        }
    }

    private func unregisterHost(_ connectionId: ObjectIdentifier) {
        let pending: (replies: [(String?) -> Void], boolReplies: [(Bool) -> Void])? = queue.sync {
            // An older host connection may be invalidated after a new one registered
            guard _hostConnectionId == connectionId else { return nil }
            _hostConnectionId = nil
            _isRunning = false
            _isUnlocked = false
            _electronProxy = nil
            // Electron is gone, nobody will ever deliver these
            let pending = (Array(_pendingReplies.values), Array(_pendingBoolReplies.values))
            _pendingReplies.removeAll()
            _pendingBoolReplies.removeAll()
            return pending
        }
        pending?.replies.forEach { $0(nil) }
        pending?.boolReplies.forEach { $0(false) }
    }

    func electronProxy() -> (any ElectronCallbackProtocol)? {
        queue.sync { _electronProxy }
    }

    func storePendingReply(_ requestId: String, reply: @escaping (String?) -> Void) {
        queue.sync { _pendingReplies[requestId] = reply }
        scheduleTimeout { [weak self] in
            self?.completePendingReply(requestId, payload: nil)
        }
    }

    func completePendingReply(_ requestId: String, payload: String?) {
        let reply = queue.sync { _pendingReplies.removeValue(forKey: requestId) }
        reply?(payload)
    }

    func storePendingBoolReply(_ requestId: String, reply: @escaping (Bool) -> Void) {
        queue.sync { _pendingBoolReplies[requestId] = reply }
        scheduleTimeout { [weak self] in
            self?.completePendingBoolReply(requestId, payload: false)
        }
    }

    func completePendingBoolReply(_ requestId: String, payload: Bool) {
        let reply = queue.sync { _pendingBoolReplies.removeValue(forKey: requestId) }
        reply?(payload)
    }

    /// Completing an already delivered request is a no-op as the reply has been removed by then
    private func scheduleTimeout(_ onTimeout: @escaping () -> Void) {
        DispatchQueue.global().asyncAfter(deadline: .now() + kPendingReplyTimeout, execute: onTimeout)
    }

    func listener(_ listener: NSXPCListener,
                  shouldAcceptNewConnection conn: NSXPCConnection) -> Bool {
        conn.setCodeSigningRequirement(kPeerCodeSigningRequirement)
        os_log("Accepted XPC connection from peer (pid %d) pending code-signing check",
               log: log, type: .info, conn.processIdentifier)
        let handler = PassXPCHandler(service: self, connection: conn)
        conn.exportedInterface = NSXPCInterface(with: PassXPCServiceProtocol.self)
        conn.exportedObject = handler
        // Allow service to call back to Electron on this connection
        conn.remoteObjectInterface = NSXPCInterface(with: ElectronCallbackProtocol.self)

        conn.resume()
        return true
    }
}
