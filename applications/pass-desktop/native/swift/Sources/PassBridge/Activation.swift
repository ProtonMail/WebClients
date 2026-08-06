import AuthenticationServices
import Foundation

@_cdecl("swift_is_autofill_supported")
public func isAutofillSupported() -> Bool {
    if #available(macOS 14.4, *) {
        true
    } else {
        false
    }
}

@_cdecl("swift_is_autofill_enabled")
public func isAutofillEnabled() -> Bool {
    if #available(macOS 14.4, *) {
        var enabled = false
        let store = ASCredentialIdentityStore.shared
        let semaphore = DispatchSemaphore(value: 0)
        store.getState { state in
            enabled = state.isEnabled
            semaphore.signal()
        }
        semaphore.wait()
        return enabled
    } else {
        return false
    }
}

@_cdecl("swift_can_enable_autofill_in_app")
public func canEnableAutofillInApp() -> Bool {
    if #available(macOS 15.0, *) {
        true
    } else {
        false
    }
}

@_cdecl("swift_enable_autofill")
public func enableAutofill() -> UnsafeMutablePointer<CChar>? {
    if #available(macOS 15.0, *) {
        let semaphore = DispatchSemaphore(value: 0)
        ASSettingsHelper.requestToTurnOnCredentialProviderExtension { _ in
            semaphore.signal()
        }
        semaphore.wait()
        return nil
    } else {
        return strdup("Enabling AutoFill from inside the app is only available on macOS 15.0+")
    }
}
