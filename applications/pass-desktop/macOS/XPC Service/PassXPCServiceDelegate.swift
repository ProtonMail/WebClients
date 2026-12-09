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

private func executableIdentity() -> (dev_t, ino_t)? {
    var info = stat()
    guard let path = Bundle.main.executablePath, stat(path, &info) == 0 else { return nil }
    return (info.st_dev, info.st_ino)
}

enum PeerRole: String {
    case host = "me.proton.pass.electron"
    case autofillExtension = "me.proton.pass.electron.autofill"

    /// `identifier` is chosen by whoever signs the binary, so it is bound to Proton's team through the
    /// Developer ID certificate, and again through `com.apple.application-identifier`: a restricted
    /// entitlement AMFI only honours when a provisioning profile of that team backs it. This is why
    /// the app and its extension embed Developer ID provisioning profiles (`signing/` and fastlane
    /// `build_developer_id`).
    var requirement: String {
        let req = passCodeSigningRequirement(identifier: rawValue, applicationIdentifier: true)
        var parsed: SecRequirement?
        let status = SecRequirementCreateWithString(req as CFString, [], &parsed)
        precondition(status == errSecSuccess, "Malformed peer code-signing requirement (status \(status)): \(req)")
        return req
    }

    /// Best-effort guess from the pid, only used to pick which requirement to enforce:
    /// `setCodeSigningRequirement` then checks every message against the peer's audit token,
    /// so a wrong guess (pid reuse) makes the connection fail rather than gain a role.
    static func guess(pid: pid_t) -> PeerRole? {
        var code: SecCode?
        let attributes = [kSecGuestAttributePid: pid] as CFDictionary
        guard SecCodeCopyGuestWithAttributes(nil, attributes, [], &code) == errSecSuccess,
              let code else { return nil }
        return [PeerRole.host, .autofillExtension].first { role in
            var req: SecRequirement?
            guard SecRequirementCreateWithString(role.requirement as CFString, [], &req) == errSecSuccess
            else { return false }
            return SecCodeCheckValidity(code, [], req) == errSecSuccess
        }
    }
}

final class PassXPCServiceDelegate: NSObject, NSXPCListenerDelegate {
    private let launchedExecutableIdentity = executableIdentity()
    private let queue = DispatchQueue(label: "me.proton.pass.electron.xpcservice.state")
    private var _isRunning = false
    private var _isUnlocked = false
    private var _passkeysDisabled = false
    private var _hostConnectionId: ObjectIdentifier?
    private var _electronProxy: (any ElectronCallbackProtocol)?
    private var _pendingReplies: [String: (String?) -> Void] = [:]
    private var _pendingBoolReplies: [String: (Bool) -> Void] = [:]

    override init() {
        super.init()
        // Force eager validation of the requirement strings at startup.
        _ = PeerRole.host.requirement
        _ = PeerRole.autofillExtension.requirement
    }

    // swiftlint:disable:next large_tuple
    var state: (isRunning: Bool, isUnlocked: Bool, passkeysDisabled: Bool) {
        queue.sync { (_isRunning, _isUnlocked, _passkeysDisabled) }
    }

    func registerHost(_ conn: NSXPCConnection) {
        let connectionId = ObjectIdentifier(conn)
        queue.sync {
            _hostConnectionId = connectionId
            _isRunning = true
            _isUnlocked = false
            _passkeysDisabled = false
            _electronProxy = conn.remoteObjectProxy as? any ElectronCallbackProtocol
        }
        conn.invalidationHandler = { [weak self] in
            self?.unregisterHost(connectionId)
        }
    }

    func setHostState(isUnlocked: Bool, passkeysDisabled: Bool, from conn: NSXPCConnection?) {
        let accepted = queue.sync {
            guard let conn, _hostConnectionId == ObjectIdentifier(conn) else { return false }
            _isUnlocked = isUnlocked
            _passkeysDisabled = passkeysDisabled
            return true
        }
        if !accepted {
            os_log("Ignoring host state from unregistered connection", log: log, type: .error)
        }
    }

    private func unregisterHost(_ connectionId: ObjectIdentifier) {
        let pending: (replies: [(String?) -> Void], boolReplies: [(Bool) -> Void])? = queue.sync {
            // An older host connection may be invalidated after a new one registered
            guard _hostConnectionId == connectionId else { return nil }
            _hostConnectionId = nil
            _isRunning = false
            _isUnlocked = false
            _passkeysDisabled = false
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
        // A stale service rejects the new build's clients until killed: exit so launchd relaunches the new binary
        // on the client's next message (the host retries every second, the extension on its next call).
        if let launchedExecutableIdentity, let currentExecutableIdentity = executableIdentity(),
           launchedExecutableIdentity != currentExecutableIdentity {
            os_log("Executable replaced by another build, exiting", log: log, type: .error)
            exit(0)
        }
        guard let role = PeerRole.guess(pid: conn.processIdentifier) else {
            os_log("Rejected XPC connection from unknown peer (pid %d)",
                   log: log, type: .error, conn.processIdentifier)
            return false
        }
        conn.setCodeSigningRequirement(role.requirement)
        os_log("Accepted XPC connection from %{public}@ (pid %d)",
               log: log, type: .info, role.rawValue, conn.processIdentifier)
        let handler = PassXPCHandler(service: self, connection: conn, role: role)
        conn.exportedInterface = NSXPCInterface(with: PassXPCServiceProtocol.self)
        conn.exportedObject = handler
        // Allow service to call back to Electron on this connection
        conn.remoteObjectInterface = NSXPCInterface(with: ElectronCallbackProtocol.self)

        conn.resume()
        return true
    }
}
