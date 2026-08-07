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

    func setRunning(_ value: Bool) {
        queue.sync {
            _isRunning = value
            if !value {
                _isUnlocked = false
            }
        }
    }

    func setUnlocked(_ value: Bool) {
        queue.sync { _isUnlocked = value }
    }

    func setElectronProxy(_ proxy: (any ElectronCallbackProtocol)?) {
        queue.sync { _electronProxy = proxy }
    }

    func electronProxy() -> (any ElectronCallbackProtocol)? {
        queue.sync { _electronProxy }
    }

    func storePendingReply(_ requestId: String, reply: @escaping (String?) -> Void) {
        queue.sync { _pendingReplies[requestId] = reply }
    }

    func completePendingReply(_ requestId: String, payload: String?) {
        let reply = queue.sync { _pendingReplies.removeValue(forKey: requestId) }
        reply?(payload)
    }

    func storePendingBoolReply(_ requestId: String, reply: @escaping (Bool) -> Void) {
        queue.sync { _pendingBoolReplies[requestId] = reply }
    }

    func completePendingBoolReply(_ requestId: String, payload: Bool) {
        let reply = queue.sync { _pendingBoolReplies.removeValue(forKey: requestId) }
        reply?(payload)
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

        handler.onRegisterHost = { [weak self, weak conn] in
            guard let self, let conn else { return }
            setElectronProxy(conn.remoteObjectProxy as? any ElectronCallbackProtocol)
            conn.invalidationHandler = { [weak self] in
                self?.setRunning(false)
                self?.setElectronProxy(nil)
            }
        }

        conn.resume()
        return true
    }
}
