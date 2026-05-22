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
}

extension HostAppBridgeProtocol {
    @concurrent
    func getFavIcon(shareId: String, itemId: String) async -> Data? {
        try? await Task.sleep(for: .seconds(0.5))
        return Data(base64Encoded: "iVBORw0KGgoAAAANSUhEUgAAABgAAAAYCAYAAADgdz34AAAABHNCSVQICAgIfAhkiAAAAAlwSFlzAAAAsQAAALEBxi1JjQAAABl0RVh0U29mdHdhcmUAd3d3Lmlua3NjYXBlLm9yZ5vuPBoAAAI1SURBVEiJrdXLShZQEAfwn9JX2qY0MEsXUi3cFLUpKBLcBPUCIT1AWBstpZ6gMmgThPoE0oV2PkBSQbswCakI6WJGpXQhb8XX4ox6/FD7qG9g4Jz/3M6ZMzOH8qgKPfiIKVwo065s6kER/RiIdXelnO/ED9zKsH58R0MlAlzDN2zPsLoIcOVvxlXZuoA27MVvTOIZHmEY50psB3ASx3AAu1CN1xjBYq7ciOdSbtfiO2jN9FsDW09/LHwu0018whFsDm7BYJzkcxg+CC4Gthg3aQmbLTgasuviStCMp3iCheAJ/MQrdOBrpLAt1h0hmw3dBczjMUbRlN/gUgh3W03D4aCIcZwKHg9sNnRyao5gXTlYLzXR3Qxrj5POSI1VQG1wIbCZ0GnP7O7ji9VVR1y5GIbdUn6L6Av5+bjlPDoD6wudxbDpjf3pUudKDIpS/U8HVhuOl2RzqAnZdOguyW7kDqutpir/T7/WE5yxMmPWSlGndPI5nA2sNEUXY99R6nyH1Ae3M2ytR64J3uiR70kFU58HuKxyZdoklWkvK29wWJofkyXKL6QmOiG1/nBwY2AToZPTezwMn8sB3uKQ1KXVkYIWqXr2YQjb4hAjsR4K2VbskcZEjZXh9y6P2igNqEoNu1HpH7EpDKZwEMfjVAvSQ41J43payvsSjUsP/CZOvD8cFvAyUrRuuZbSVenDqcuwemV+OOVQQzjrz7DBCFqRL5NU80Vp9g/GumtDi38M8iG4bOd/AMggx0bY+SmpAAAAAElFTkSuQmCC")
    }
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
}

private extension HostAppBridge {
    func getHostState(completion: @escaping (Result<HostAppState, any Error>) -> Void) {
        withProxy(onSuccess: { proxy, finish in
            proxy.getHostState { isRunning, isUnlocked in
                completion(.success(.init(isRunning: isRunning, isUnlocked: isUnlocked)))
                finish()
            }
        }, onError: { error in
            completion(.failure(error))
        })
    }

    /// Asks Electron for every login it has and receives a JSON-encoded array back.
    func requestItems(completion: @escaping (Result<String?, any Error>) -> Void) {
        withProxy(onSuccess: { proxy, finish in
            proxy.requestItems { itemsJson in
                completion(.success(itemsJson))
                finish()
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
        withProxy(onSuccess: { proxy, finish in
            proxy.requestCredentials(shareId, itemId: itemId) { json in
                completion(.success(json))
                finish()
            }
        }, onError: { error in
            completion(.failure(error))
        })
    }

    func withProxy(onSuccess: @escaping (any PassXPCServiceProtocol, _ finish: @escaping () -> Void) -> Void,
                   onError: @escaping (any Error) -> Void) {
        os_log("[XPC] Opening connection with machServiceName: %{public}@",
               log: log, type: .info, kXPCServiceName)
        let conn = NSXPCConnection(machServiceName: kXPCServiceName)
        conn.remoteObjectInterface = NSXPCInterface(with: PassXPCServiceProtocol.self)

        let lock = NSLock()
        var didFinishCleanly = false
        let finish = {
            lock.lock()
            didFinishCleanly = true
            lock.unlock()
            conn.invalidate()
        }

        conn.interruptionHandler = {
            os_log("[XPC] Connection interrupted", log: log, type: .error)
        }
        conn.invalidationHandler = {
            lock.lock()
            let clean = didFinishCleanly
            lock.unlock()
            if clean {
                os_log("[XPC] Connection closed", log: log, type: .info)
            } else {
                os_log("[XPC] Connection invalidated unexpectedly", log: log, type: .error)
            }
        }
        conn.resume()

        let proxy = conn.remoteObjectProxyWithErrorHandler { error in
            os_log("[XPC] Proxy error: %{public}@",
                   log: log, type: .error, error.localizedDescription)
            onError(error)
            conn.invalidate()
        } as? any PassXPCServiceProtocol

        if let proxy {
            onSuccess(proxy, finish)
        } else {
            os_log("[XPC] Protocol cast failed", log: log, type: .error)
            onError(AutoFillError.xpcProtocolCastFailed)
            conn.invalidate()
            finish()
        }
    }
}
