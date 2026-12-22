import Core
import Foundation
import os.log

private let log = OSLog(subsystem: "me.proton.pass.electron", category: "xpc-host")

/// C function pointer registered by Rust so Swift can dispatch into the JS event loop.
private var gItemsDispatchFn: (@convention(c) (UnsafePointer<CChar>?) -> Void)?
/// C function pointer for credentials requests; the JS side replies via swift_deliver_credentials.
private var gCredentialsDispatchFn: (@convention(c) (
    _ requestId: UnsafePointer<CChar>?,
    _ shareId: UnsafePointer<CChar>?,
    _ itemId: UnsafePointer<CChar>?
) -> Void)?
/// C function pointer for item icon requests; the JS side replies via swift_deliver_item_icon.
private var gIconDispatchFn: (@convention(c) (
    _ requestId: UnsafePointer<CChar>?,
    _ shareId: UnsafePointer<CChar>?,
    _ itemId: UnsafePointer<CChar>?
) -> Void)?
/// C function pointer for item autofilled notifications; fire-and-forget (no reply expected).
private var gItemAutofilledDispatchFn: (@convention(c) (
    _ requestId: UnsafePointer<CChar>?,
    _ shareId: UnsafePointer<CChar>?,
    _ itemId: UnsafePointer<CChar>?,
    _ url: UnsafePointer<CChar>?
) -> Void)?
/// C function pointer for telemetry events recorded by the extension; fire-and-forget (no reply expected).
private var gTelemetryEventDispatchFn: (@convention(c) (
    _ requestId: UnsafePointer<CChar>?,
    _ eventJson: UnsafePointer<CChar>?
) -> Void)?
/// C function pointer for passkey creation notifications; Swift replies with a Bool via
/// swift_deliver_passkey_creation_result after Electron has processed the passkey.
private var gPasskeyCreationDispatchFn: (@convention(c) (
    _ requestId: UnsafePointer<CChar>?,
    _ shareId: UnsafePointer<CChar>?,
    _ itemId: UnsafePointer<CChar>?,
    _ keyId: UnsafePointer<CChar>?,
    _ content: UnsafePointer<CChar>?,
    _ domain: UnsafePointer<CChar>?,
    _ rpId: UnsafePointer<CChar>?,
    _ rpName: UnsafePointer<CChar>?,
    _ userName: UnsafePointer<CChar>?,
    _ userDisplayName: UnsafePointer<CChar>?,
    _ userId: UnsafePointer<CChar>?,
    _ credentialId: UnsafePointer<CChar>?,
    _ userHandle: UnsafePointer<CChar>?
) -> Void)?

@_cdecl("swift_register_items_dispatch_fn")
public func registerItemsDispatchFn(
    _ fn: (@convention(c) (UnsafePointer<CChar>?) -> Void)?
) {
    gItemsDispatchFn = fn
}

@_cdecl("swift_register_credentials_dispatch_fn")
public func registerCredentialsDispatchFn(
    _ fn: (@convention(c) (
        UnsafePointer<CChar>?,
        UnsafePointer<CChar>?,
        UnsafePointer<CChar>?
    ) -> Void)?
) {
    gCredentialsDispatchFn = fn
}

@_cdecl("swift_register_icon_dispatch_fn")
public func registerIconDispatchFn(
    _ fn: (@convention(c) (
        UnsafePointer<CChar>?,
        UnsafePointer<CChar>?,
        UnsafePointer<CChar>?
    ) -> Void)?
) {
    gIconDispatchFn = fn
}

@_cdecl("swift_register_item_autofilled_dispatch_fn")
public func registerItemAutofilledDispatchFn(
    _ fn: (@convention(c) (
        UnsafePointer<CChar>?,
        UnsafePointer<CChar>?,
        UnsafePointer<CChar>?,
        UnsafePointer<CChar>?
    ) -> Void)?
) {
    gItemAutofilledDispatchFn = fn
}

@_cdecl("swift_register_telemetry_event_dispatch_fn")
public func registerTelemetryEventDispatchFn(
    _ fn: (@convention(c) (UnsafePointer<CChar>?, UnsafePointer<CChar>?) -> Void)?
) {
    gTelemetryEventDispatchFn = fn
}

@_cdecl("swift_register_passkey_creation_dispatch_fn")
public func registerPasskeyCreationDispatchFn(
    _ fn: (@convention(c) (
        UnsafePointer<CChar>?,
        UnsafePointer<CChar>?,
        UnsafePointer<CChar>?,
        UnsafePointer<CChar>?,
        UnsafePointer<CChar>?,
        UnsafePointer<CChar>?,
        UnsafePointer<CChar>?,
        UnsafePointer<CChar>?,
        UnsafePointer<CChar>?,
        UnsafePointer<CChar>?,
        UnsafePointer<CChar>?,
        UnsafePointer<CChar>?,
        UnsafePointer<CChar>?
    ) -> Void)?
) {
    gPasskeyCreationDispatchFn = fn
}

private final class ElectronCallbackHandler: NSObject, ElectronCallbackProtocol {
    static let shared = ElectronCallbackHandler()

    func onItemsRequested(requestId: String) {
        requestId.withCString { rid in
            gItemsDispatchFn?(rid)
        }
    }

    func onCredentialsRequested(requestId: String, shareId: String, itemId: String) {
        requestId.withCString { rid in
            shareId.withCString { sid in
                itemId.withCString { iid in
                    gCredentialsDispatchFn?(rid, sid, iid)
                }
            }
        }
    }

    func onItemIconRequested(requestId: String, shareId: String, itemId: String) {
        requestId.withCString { rid in
            shareId.withCString { sid in
                itemId.withCString { iid in
                    gIconDispatchFn?(rid, sid, iid)
                }
            }
        }
    }

    func onItemAutofilled(requestId: String, shareId: String, itemId: String, url: String?) {
        requestId.withCString { rid in
            shareId.withCString { sid in
                itemId.withCString { iid in
                    if let url {
                        url.withCString { u in
                            gItemAutofilledDispatchFn?(rid, sid, iid, u)
                        }
                    } else {
                        gItemAutofilledDispatchFn?(rid, sid, iid, nil)
                    }
                }
            }
        }
    }

    func onTelemetryEvent(requestId: String, eventJson: String) {
        requestId.withCString { rid in
            eventJson.withCString { json in
                gTelemetryEventDispatchFn?(rid, json)
            }
        }
    }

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
    {
        requestId.withCString { rid in
            shareId.withCString { sid in
                itemId.withCString { iid in
                    keyId.withCString { kid in
                        content.withCString { cnt in
                            domain.withCString { dom in
                                rpId.withCString { rpi in
                                    rpName.withCString { rpn in
                                        userName.withCString { un in
                                            userDisplayName.withCString { udn in
                                                userId.withCString { uid in
                                                    credentialId.withCString { cid in
                                                        userHandle.withCString { uh in
                                                            gPasskeyCreationDispatchFn?(rid, sid, iid,
                                                                                        kid, cnt, dom,
                                                                                        rpi, rpn, un,
                                                                                        udn, uid, cid, uh)
                                                        }
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

private final class HostConnectionManager {
    static let shared = HostConnectionManager()
    private let lock = NSLock()
    private var connection: NSXPCConnection?
    private var shouldReconnect = false
    private var lastState: (isUnlocked: Bool, passkeysDisabled: Bool)?

    func connect() {
        let conn: NSXPCConnection? = lock.withLock {
            shouldReconnect = true
            guard connection == nil else { return nil }
            let conn = makeConnection()
            connection = conn
            return conn
        }
        guard let conn else {
            os_log("connect() skipped — connection already exists", log: log, type: .info)
            return
        }
        conn.resume()
        registerHost(on: conn)
    }

    private func makeConnection() -> NSXPCConnection {
        os_log("connect() opening NSXPCConnection(serviceName: %{public}@)", log: log, type: .info, kXPCServiceName)
        let conn = NSXPCConnection(serviceName: kXPCServiceName)
        conn.setCodeSigningRequirement(passCodeSigningRequirement(identifier: kXPCServiceName))
        let connId = ObjectIdentifier(conn)
        conn.remoteObjectInterface = NSXPCInterface(with: PassXPCServiceProtocol.self)
        conn.exportedInterface = NSXPCInterface(with: ElectronCallbackProtocol.self)
        conn.exportedObject = ElectronCallbackHandler.shared
        conn.interruptionHandler = { [weak self, weak conn] in
            os_log("XPC connection interrupted — re-registering host", log: log, type: .error)
            // Delayed like reconnects: a service that keeps rejecting the host would otherwise
            // interrupt every attempt and spin this handler in a tight loop.
            DispatchQueue.global().asyncAfter(deadline: .now() + 1) { [weak self, weak conn] in
                guard let self, let conn, lock.withLock({ self.shouldReconnect }) else { return }
                registerHost(on: conn)
            }
        }
        conn.invalidationHandler = { [weak self] in
            os_log("XPC connection invalidated", log: log, type: .error)
            guard let self else { return }
            let reconnect = lock.withLock {
                if let current = self.connection, ObjectIdentifier(current) == connId {
                    self.connection = nil
                }
                return self.shouldReconnect
            }
            guard reconnect else { return }
            DispatchQueue.global().asyncAfter(deadline: .now() + 1) { [weak self] in self?.connect() }
        }
        return conn
    }

    private func registerHost(on conn: NSXPCConnection) {
        guard let p = proxy(on: conn) else {
            os_log("proxy() returned nil — protocol cast failed", log: log, type: .error)
            return
        }
        p.registerHost {
            os_log("registerHost reply received from XPC service", log: log, type: .info)
        }
        lock.withLock {
            if let lastState {
                p.notifyHostState(isUnlocked: lastState.isUnlocked, passkeysDisabled: lastState.passkeysDisabled)
            }
        }
    }

    func disconnect() {
        os_log("disconnect()", log: log, type: .info)
        let conn = lock.withLock {
            shouldReconnect = false
            defer { connection = nil }
            return connection
        }
        conn?.invalidate()
    }

    func notifyState(isUnlocked: Bool, passkeysDisabled: Bool) {
        lock.withLock {
            lastState = (isUnlocked, passkeysDisabled)
            guard let conn = connection else {
                os_log("notifyState(%{public}@) ignored — no connection",
                       log: log,
                       type: .error,
                       isUnlocked ? "true" : "false")
                return
            }
            os_log("notifyState(%{public}@) sending", log: log, type: .info, isUnlocked ? "true" : "false")
            proxy(on: conn)?.notifyHostState(isUnlocked: isUnlocked, passkeysDisabled: passkeysDisabled)
        }
    }

    private var currentConnection: NSXPCConnection? {
        lock.withLock { connection }
    }

    func deliverItems(requestId: String, itemsJson: String?) {
        guard let conn = currentConnection else { return }
        proxy(on: conn)?.deliverItems(requestId: requestId, itemsJson: itemsJson)
    }

    func deliverCredentials(requestId: String, credentialsJson: String?) {
        guard let conn = currentConnection else { return }
        proxy(on: conn)?.deliverCredentials(requestId, credentialsJson: credentialsJson)
    }

    func deliverItemIcon(requestId: String, iconDataURL: String?) {
        guard let conn = currentConnection else { return }
        proxy(on: conn)?.deliverItemIcon(requestId: requestId, iconDataURL: iconDataURL)
    }

    func deliverPasskeyCreationResult(requestId: String, handled: Bool) {
        guard let conn = currentConnection else { return }
        proxy(on: conn)?.deliverPasskeyCreationResult(requestId: requestId, handled: handled)
    }

    private func proxy(on conn: NSXPCConnection) -> (any PassXPCServiceProtocol)? {
        conn.remoteObjectProxyWithErrorHandler { error in
            os_log("XPC proxy error: %{public}@", log: log, type: .error, error.localizedDescription)
        } as? any PassXPCServiceProtocol
    }
}

@_cdecl("swift_notify_host_running")
public func notifyHostRunning(_ isRunning: Bool) {
    os_log("swift_notify_host_running(%{public}@) called", log: log, type: .info, isRunning ? "true" : "false")
    if isRunning {
        HostConnectionManager.shared.connect()
    } else {
        HostConnectionManager.shared.disconnect()
    }
}

@_cdecl("swift_notify_host_state")
public func notifyHostState(_ isUnlocked: Bool, _ passkeysDisabled: Bool) {
    HostConnectionManager.shared.notifyState(isUnlocked: isUnlocked, passkeysDisabled: passkeysDisabled)
}

@_cdecl("swift_deliver_items")
public func deliverItems(_ requestId: UnsafePointer<CChar>?, _ itemsJson: UnsafePointer<CChar>?) {
    guard let requestId else { return }
    let reqId = String(cString: requestId)
    let json = itemsJson.map { String(cString: $0) }
    HostConnectionManager.shared.deliverItems(requestId: reqId, itemsJson: json)
}

@_cdecl("swift_deliver_credentials")
public func deliverCredentials(_ requestId: UnsafePointer<CChar>?,
                               _ credentialsJson: UnsafePointer<CChar>?)
{
    guard let requestId else { return }
    let reqId = String(cString: requestId)
    let json = credentialsJson.map { String(cString: $0) }
    HostConnectionManager.shared.deliverCredentials(requestId: reqId, credentialsJson: json)
}

@_cdecl("swift_deliver_item_icon")
public func deliverItemIcon(_ requestId: UnsafePointer<CChar>?,
                            _ iconDataURL: UnsafePointer<CChar>?)
{
    guard let requestId else { return }
    let reqId = String(cString: requestId)
    let url = iconDataURL.map { String(cString: $0) }
    HostConnectionManager.shared.deliverItemIcon(requestId: reqId, iconDataURL: url)
}

@_cdecl("swift_deliver_passkey_creation_result")
public func deliverPasskeyCreationResult(_ requestId: UnsafePointer<CChar>?, _ handled: Bool) {
    guard let requestId else { return }
    HostConnectionManager.shared.deliverPasskeyCreationResult(requestId: String(cString: requestId),
                                                              handled: handled)
}
