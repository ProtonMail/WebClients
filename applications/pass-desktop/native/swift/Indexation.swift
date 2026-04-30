import AuthenticationServices
import Foundation

private struct Passkey: Decodable {
    let rpId: String
    let userName: String
    /// Base64
    let userHandle: String
    /// Base64
    let credentialId: String
}

private struct Login: Decodable {
    let shareId: String
    let itemId: String
    let emailOrUsername: String
    let totpUri: String
    let urls: [String]
    let passkeys: [Passkey]
    let lastUseTime: Int

    var id: String {
        shareId + "::" + itemId
    }
}

@available(macOS 14.0, *)
private extension Login {
    func toPasswordIdentities() -> [ASPasswordCredentialIdentity] {
        urls.map { url in
            let identifier = ASCredentialServiceIdentifier(identifier: url, type: .URL)
            let identity = ASPasswordCredentialIdentity(serviceIdentifier: identifier,
                                                        user: emailOrUsername,
                                                        recordIdentifier: id)
            identity.rank = lastUseTime
            return identity
        }
    }

    func toPasskeyIdentities() -> [ASPasskeyCredentialIdentity] {
        passkeys.compactMap { passkey in
            guard let credentialID = Data(base64Encoded: passkey.credentialId),
                  let userHandle = Data(base64Encoded: passkey.userHandle)
            else {
                return nil
            }
            return ASPasskeyCredentialIdentity(relyingPartyIdentifier: passkey.rpId,
                                               userName: passkey.userName,
                                               credentialID: credentialID,
                                               userHandle: userHandle,
                                               recordIdentifier: id)
        }
    }
}

@available(macOS 15.0, *)
private extension Login {
    func toOtpEntities() -> [ASOneTimeCodeCredentialIdentity] {
        guard !totpUri.isEmpty else { return [] } 
        return urls.map { url in
            let identifier = ASCredentialServiceIdentifier(identifier: url, type: .URL)
            let identity = ASOneTimeCodeCredentialIdentity(serviceIdentifier: identifier,
                                                           label: emailOrUsername,
                                                           recordIdentifier: id)
            identity.rank = lastUseTime
            return identity
        }
    }
}

@available(macOS 14.0, *)
private func removeAllCredentialIdentities() throws {
    var error: (any Error)?
    let store = ASCredentialIdentityStore.shared
    let semaphore = DispatchSemaphore(value: 0)
    store.removeAllCredentialIdentities { _, removalError in
        error = removalError
        semaphore.signal()
    }
    semaphore.wait()
    if let error {
        throw error
    }
}

@available(macOS 14.0, *)
private func saveCredentialIdentities(_ identities: [any ASCredentialIdentity]) throws {
    var error: (any Error)?
    let store = ASCredentialIdentityStore.shared
    let semaphore = DispatchSemaphore(value: 0)
    store.saveCredentialIdentities(identities) { _, saveError in
        error = saveError
        semaphore.signal()
    }
    semaphore.wait()
    if let error {
        throw error
    }
}

@_cdecl("swift_index_logins")
public func indexLogins(loginsJson: UnsafePointer<CChar>) -> UnsafeMutablePointer<CChar>? {
    guard let data = String(cString: loginsJson).data(using: .utf8) else {
        return strdup("Error while indexing logins: not UTF8 string")
    }

    guard #available(macOS 14.0, *) else {
        return strdup("Error while indexing logins: AutoFill extension requires macOS 14.0")
    }

    guard isAutofillEnabled() else {
        return nil
    }

    var indexationError: (any Error)?
    do {
        let logins = try JSONDecoder().decode([Login].self, from: data)

        let identities = logins.flatMap { login -> [any ASCredentialIdentity] in
            var ids: [any ASCredentialIdentity] = login.toPasswordIdentities()
            ids += login.toPasskeyIdentities()
            if #available(macOS 15.0, *) {
                ids += login.toOtpEntities()
            }
            return ids
        }

        try removeAllCredentialIdentities()
        try saveCredentialIdentities(identities)
    } catch {
        indexationError = error
    }

    if let indexationError {
        let errorMessage = "Error while indexing logins: \(indexationError.localizedDescription)"
        return strdup(errorMessage)
    }
    return nil
}
