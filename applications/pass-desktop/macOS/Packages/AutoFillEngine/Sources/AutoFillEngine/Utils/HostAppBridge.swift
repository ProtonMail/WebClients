//
// HostAppBridge.swift
// Proton Pass - Created on 22/05/2026.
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

protocol HostAppBridgeProtocol: Sendable {
    @concurrent
    func getHostState() async throws -> HostAppState

    @concurrent
    func requestLoginItems() async throws -> [BridgedLogin]

    @concurrent
    func requestCredentials(combinedId: String) async throws -> BridgedCredentials

    @concurrent
    func getFavIcon(shareId: String, itemId: String) async throws -> Data?

    @concurrent
    func notifyItemAutofilled(shareId: String, itemId: String, url: String?) async throws

    @concurrent
    func notifyPasskeyCreated(shareId: String, itemId: String, passkey: Passkey) async throws -> Bool

    /// Best effort, fire-and-forget: never throws, doesn't wait for the host
    @concurrent
    func recordTelemetry(_ event: NativeAutofillTelemetryEvent) async
}

private let log = OSLog(subsystem: "me.proton.pass.electron", category: "xpc-extension")

/// Queries the PassXPCService for host app state and items.
/// Creates a per-call connection — the extension is short-lived and doesn't need a persistent link.
final class HostAppBridge: HostAppBridgeProtocol {
    init() {}

    @concurrent
    func getHostState() async throws -> HostAppState {
        try await withCheckedThrowingContinuation { continuation in
            getHostState { result in
                switch result {
                case let .success(object):
                    continuation.resume(returning: object)

                case let .failure(error) where error.isXPCConnectionError:
                    // The host app's mach service isn't reachable, i.e. the host app isn't running
                    continuation.resume(returning: .init(isRunning: false, isUnlocked: false,
                                                         passkeysDisabled: false))

                case let .failure(error):
                    continuation.resume(throwing: error)
                }
            }
        }
    }

    @concurrent
    func requestLoginItems() async throws -> [BridgedLogin] {
        try await withCheckedThrowingContinuation { continuation in
            requestItems { result in
                switch result {
                case let .success(loginsJson):
                    guard let loginsJson else {
                        return continuation.resume(returning: [])
                    }

                    guard let data = loginsJson.data(using: .utf8) else {
                        return continuation.resume(throwing: AutoFillError.notUTF8String(#function))
                    }

                    do {
                        let logins = try JSONDecoder().decode([BridgedLogin].self, from: data)
                        continuation.resume(returning: logins)
                    } catch {
                        continuation.resume(throwing: error)
                    }

                case let .failure(error):
                    continuation.resume(throwing: error)
                }
            }
        }
    }

    @concurrent
    func requestCredentials(combinedId: String) async throws -> BridgedCredentials {
        try await withCheckedThrowingContinuation { continuation in
            let ids = combinedId.components(separatedBy: "::")
            guard ids.count == 2,
                  let shareId = ids.first,
                  let itemId = ids.last else {
                return continuation.resume(throwing: AutoFillError.unknownCombinedId(combinedId))
            }
            requestCredentials(shareId: shareId, itemId: itemId) { result in
                switch result {
                case let .success(credsJson):
                    guard let credsJson else {
                        let error = AutoFillError.credentialsNotFound(shareId: shareId,
                                                                      itemId: itemId)
                        return continuation.resume(throwing: error)
                    }

                    guard let data = credsJson.data(using: .utf8) else {
                        continuation.resume(throwing: AutoFillError.notUTF8String(#function))
                        return
                    }

                    do {
                        let credentials = try JSONDecoder().decode(BridgedCredentials.self, from: data)
                        continuation.resume(returning: credentials)
                    } catch {
                        continuation.resume(throwing: error)
                    }

                case let .failure(error):
                    continuation.resume(throwing: error)
                }
            }
        }
    }

    @concurrent
    func notifyItemAutofilled(shareId: String, itemId: String, url: String?) async throws {
        try await withCheckedThrowingContinuation { continuation in
            withProxy(onSuccess: { proxy, complete in
                proxy.notifyItemAutofilled(shareId: shareId, itemId: itemId, url: url)
                complete { continuation.resume() }
            }, onError: { error in
                continuation.resume(throwing: error)
            })
        }
    }

    @concurrent
    func recordTelemetry(_ event: NativeAutofillTelemetryEvent) async {
        guard let eventJson = event.json else { return }
        await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
            withProxy(onSuccess: { proxy, complete in
                proxy.recordTelemetryEvent(eventJson)
                complete { continuation.resume() }
            }, onError: { _ in
                continuation.resume()
            })
        }
    }

    @concurrent
    func getFavIcon(shareId: String, itemId: String) async throws -> Data? {
        try await withCheckedThrowingContinuation { continuation in
            requestItemIcon(shareId: shareId, itemId: itemId) { result in
                switch result {
                case let .success(dataUrl):
                    do {
                        let data = try Self.parseBase64ImageUrl(dataUrl, shareId: shareId, itemId: itemId)
                        continuation.resume(returning: data)
                    } catch {
                        continuation.resume(throwing: error)
                    }

                case let .failure(error):
                    continuation.resume(throwing: error)
                }
            }
        }
    }

    @concurrent
    func notifyPasskeyCreated(shareId: String, itemId: String, passkey: Passkey) async throws -> Bool {
        try await withCheckedThrowingContinuation { continuation in
            withProxy(onSuccess: { proxy, complete in
                proxy.notifyPasskeyCreated(shareId: shareId,
                                           itemId: itemId,
                                           keyId: passkey.keyId,
                                           content: passkey.content,
                                           domain: passkey.domain,
                                           rpId: passkey.rpId,
                                           rpName: passkey.rpName,
                                           userName: passkey.userName,
                                           userDisplayName: passkey.userDisplayName,
                                           userId: passkey.userId,
                                           credentialId: passkey.credentialId,
                                           userHandle: passkey.userHandle) { handled in
                    complete { continuation.resume(returning: handled) }
                }
            }, onError: { error in
                continuation.resume(throwing: error)
            })
        }
    }
}

private extension HostAppBridge {
    func getHostState(completion: @escaping (Result<HostAppState, any Error>) -> Void) {
        withProxy(onSuccess: { proxy, complete in
            proxy.getHostState { isRunning, isUnlocked, passkeysDisabled in
                complete {
                    completion(.success(.init(isRunning: isRunning,
                                              isUnlocked: isUnlocked,
                                              passkeysDisabled: passkeysDisabled)))
                }
            }
        }, onError: { error in
            completion(.failure(error))
        })
    }

    /// Asks Electron for every login it has and receives a JSON-encoded array back.
    func requestItems(completion: @escaping (Result<String?, any Error>) -> Void) {
        withProxy(onSuccess: { proxy, complete in
            proxy.requestItems { itemsJson in
                complete { completion(.success(itemsJson)) }
            }
        }, onError: { error in
            completion(.failure(error))
        })
    }

    /// Asks Electron for the secret material of a single login (password / TOTP / passkeys), identified by its
    /// share + item IDs.
    func requestCredentials(shareId: String,
                            itemId: String,
                            completion: @escaping (Result<String?, any Error>) -> Void) {
        withProxy(onSuccess: { proxy, complete in
            proxy.requestCredentials(shareId: shareId, itemId: itemId) { json in
                complete { completion(.success(json)) }
            }
        }, onError: { error in
            completion(.failure(error))
        })
    }

    /// Asks Electron for the favicon image of a single login item, identified by its share + item IDs.
    /// The reply is a data URL string (or nil if unavailable).
    func requestItemIcon(shareId: String,
                         itemId: String,
                         completion: @escaping (Result<String?, any Error>) -> Void) {
        withProxy(onSuccess: { proxy, complete in
            proxy.requestItemIcon(shareId: shareId, itemId: itemId) { dataUrl in
                complete { completion(.success(dataUrl)) }
            }
        }, onError: { error in
            completion(.failure(error))
        })
    }

    static func parseBase64ImageUrl(_ url: String?, shareId: String, itemId: String) throws -> Data? {
        guard let url else { return nil }
        let parseError = AutoFillError.failedToParseBase64ImageUrl(shareId: shareId,
                                                                   itemId: itemId)
        guard let range = url.range(of: ";base64,") else { throw parseError }
        let base64 = String(url[range.upperBound...])
        guard let data = Data(base64Encoded: base64) else { throw parseError }
        return data
    }

    /// `complete` must wrap the success completion: the reply block and the proxy error handler are not
    /// mutually exclusive, so whichever fires first wins and later ones are ignored (avoids resuming a
    /// continuation twice).
    func withProxy(onSuccess: (any PassXPCServiceProtocol,
                               _ complete: @escaping (() -> Void) -> Void) -> Void,
                   onError: @escaping (any Error) -> Void) {
        os_log("[XPC] Opening connection with machServiceName: %{public}@",
               log: log,
               type: .info,
               kXPCServiceName)
        let conn = NSXPCConnection(machServiceName: kXPCServiceName)
        conn.setCodeSigningRequirement(passCodeSigningRequirement(identifier: kXPCServiceName))
        conn.remoteObjectInterface = NSXPCInterface(with: PassXPCServiceProtocol.self)

        let lock = NSLock()
        var didComplete = false
        var didFinishCleanly = false
        // Returns `true` only for the first caller
        let claimCompletion: (_ cleanly: Bool) -> Bool = { cleanly in
            lock.withLock {
                guard !didComplete else { return false }
                didComplete = true
                didFinishCleanly = cleanly
                return true
            }
        }
        let complete: (() -> Void) -> Void = { work in
            guard claimCompletion(true) else { return }
            work()
            conn.invalidate()
        }

        conn.interruptionHandler = {
            os_log("[XPC] Connection interrupted", log: log, type: .error)
        }
        conn.invalidationHandler = {
            if lock.withLock({ didFinishCleanly }) {
                os_log("[XPC] Connection closed", log: log, type: .info)
            } else {
                os_log("[XPC] Connection invalidated unexpectedly", log: log, type: .error)
            }
        }
        conn.resume()

        let proxy = conn.remoteObjectProxyWithErrorHandler { error in
            os_log("[XPC] Proxy error: %{public}@", log: log, type: .error, error.localizedDescription)
            guard claimCompletion(false) else { return }
            onError(error)
            conn.invalidate()
        } as? any PassXPCServiceProtocol

        if let proxy {
            onSuccess(proxy, complete)
        } else {
            os_log("[XPC] Protocol cast failed", log: log, type: .error)
            guard claimCompletion(false) else { return }
            onError(AutoFillError.xpcProtocolCastFailed)
            conn.invalidate()
        }
    }
}

extension Error {
    var isXPCConnectionError: Bool {
        let error = self as NSError
        return error.domain == NSCocoaErrorDomain &&
            [NSXPCConnectionInvalid, NSXPCConnectionInterrupted].contains(error.code)
    }
}
