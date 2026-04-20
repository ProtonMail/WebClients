import AuthenticationServices
import Foundation

@_cdecl("swift_index_logins")
public func index_logins() -> UnsafeMutablePointer<CChar>? {
    if Bool.random() {
        return strdup("Mocked error from Swift indexLogins function")
    }
    return nil
}
