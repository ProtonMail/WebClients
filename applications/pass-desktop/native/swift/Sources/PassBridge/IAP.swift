import Foundation
import Payment
import PaymentCoreFFI
import PaymentPurchase
import StoreKit

private enum IapPlanType: String, Codable {
    case pass
    case bundle
}

private struct IapPlan: Codable {
    let id: String
    let displayName: String
    let displayPrice: String
    let planType: IapPlanType
}

private struct IapError: Codable {
    let error: String
}

private enum PaymentBridgeError: Error, LocalizedError {
    case bridgeUnavailable
    case http(String)

    var errorDescription: String? {
        switch self {
        case .bridgeUnavailable: "Payment HTTP bridge not registered"
        case let .http(message): message
        }
    }
}

/// C function pointer registered by Rust so Swift can ask the Electron renderer to perform an
/// HTTP request; the JS side replies via `swift_deliver_http_response`, correlated by requestId.
private var gHttpDispatchFn: (@convention(c) (
    _ requestId: UnsafePointer<CChar>?,
    _ method: UnsafePointer<CChar>?,
    _ endpoint: UnsafePointer<CChar>?,
    _ body: UnsafePointer<CChar>?
) -> Void)?

/// C function pointer registered by Rust so Swift can push the Payment SDK's processing state to
/// the Electron renderer during a payment flow.
private var gPaymentSessionStateDispatchFn: (@convention(c) (Bool) -> Void)?

/// Bridges the Payment SDK's async HTTP calls to Electron. Instead of running its own URLSession,
/// Swift raises a request over `gHttpDispatchFn` and suspends on a continuation until the renderer
/// (which owns the authenticated api client — UID, cookies, app-version, token refresh) delivers
/// the response. Requests are correlated by a UUID; every request must reach `deliver` or its
/// continuation would leak, so the JS side always replies (a transport error is delivered too).
private final class PaymentHttpBridge {
    static let shared = PaymentHttpBridge()

    private let lock = NSLock()
    private var pending: [String: CheckedContinuation<HttpResponse, Error>] = [:]

    func perform(method: String, endpoint: String, body: Data?) async throws -> HttpResponse {
        guard let dispatch = gHttpDispatchFn else {
            throw PaymentBridgeError.bridgeUnavailable
        }

        let requestId = UUID().uuidString
        let bodyString = body.flatMap { String(data: $0, encoding: .utf8) }
        Log.debug("[IAP][HTTP] → \(method) \(endpoint)")

        return try await withCheckedThrowingContinuation { continuation in
            lock.lock()
            pending[requestId] = continuation
            lock.unlock()

            requestId.withCString { rid in
                method.withCString { m in
                    endpoint.withCString { ep in
                        if let bodyString {
                            bodyString.withCString { b in dispatch(rid, m, ep, b) }
                        } else {
                            dispatch(rid, m, ep, nil)
                        }
                    }
                }
            }
        }
    }

    /// Resolves the pending request. `responseJson` is `{"status":<int>,"body":{...}}` on an HTTP
    /// round-trip (any status — the SDK core interprets 4xx/5xx), or `{"error":"..."}` on a
    /// transport failure the renderer could not turn into a response.
    func deliver(requestId: String, responseJson: String) {
        lock.lock()
        let continuation = pending.removeValue(forKey: requestId)
        lock.unlock()
        guard let continuation else { return }

        guard let data = responseJson.data(using: .utf8),
              let obj = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
        else {
            continuation.resume(throwing: PaymentBridgeError.http("Invalid HTTP response payload"))
            return
        }

        if let error = obj["error"] as? String {
            Log.debug("[IAP][HTTP] ✗ transport error: \(error)")
            continuation.resume(throwing: PaymentBridgeError.http(error))
            return
        }

        let status = (obj["status"] as? Int) ?? 0
        let responseBody = (obj["body"] as? [String: Any]) ?? [:]
        Log.debug("[IAP][HTTP] ← status=\(status)")
        continuation.resume(returning: HttpResponse(status: status, body: responseBody))
    }
}

private final class PaymentManager {
    static let shared = PaymentManager()

    private let lock = NSLock()
    private var payments: Payments?

    /// Lazily creates the long-lived `Payments` instance. It holds no session of its own — all
    /// requests are routed to Electron via `PaymentHttpBridge`, which authenticates them there.
    func currentPayments() -> Payments {
        lock.lock()
        defer { lock.unlock() }
        if let payments { return payments }
        let created = Payments.initialize(httpCapability: ProtonHttpCapability())
        payments = created
        return created
    }
}

private struct ProtonHttpCapability: HttpCapability {
    func get(endpoint: String) async throws -> HttpResponse {
        try await PaymentHttpBridge.shared.perform(method: "GET", endpoint: endpoint, body: nil)
    }

    func post(endpoint: String, body: Data?) async throws -> HttpResponse {
        try await PaymentHttpBridge.shared.perform(method: "POST", endpoint: endpoint, body: body)
    }
}

@_cdecl("swift_register_http_dispatch_fn")
public func registerHttpDispatchFn(
    _ fn: (@convention(c) (
        UnsafePointer<CChar>?,
        UnsafePointer<CChar>?,
        UnsafePointer<CChar>?,
        UnsafePointer<CChar>?
    ) -> Void)?
) {
    gHttpDispatchFn = fn
}

@_cdecl("swift_deliver_http_response")
public func deliverHttpResponse(_ requestIdPtr: UnsafePointer<CChar>?,
                                _ responseJsonPtr: UnsafePointer<CChar>?)
{
    guard let requestIdPtr else { return }
    let requestId = String(cString: requestIdPtr)
    let responseJson = responseJsonPtr.map { String(cString: $0) } ?? "{\"error\":\"Empty response\"}"
    PaymentHttpBridge.shared.deliver(requestId: requestId, responseJson: responseJson)
}

@_cdecl("swift_register_payment_session_state_dispatch_fn")
public func registerPaymentSessionStateDispatchFn(
    _ fn: (@convention(c) (Bool) -> Void)?
) {
    gPaymentSessionStateDispatchFn = fn
}

private extension PaymentPurchase.SessionState {
    var isActive: Bool {
        switch self {
        case .idle:
            false

        case let .purchasing(purchasing):
            switch purchasing {
            case .inFlight: true
            case .terminal: false
            }

        case let .reconciling(reconciling):
            switch reconciling {
            case .resolving, .inFlight: true
            case .terminal: false
            }
        }
    }
}

private final class PaymentSessionStateStreamer {
    static let shared = PaymentSessionStateStreamer()

    private let lock = NSLock()
    private var task: Task<Void, Never>?

    func start() {
        lock.lock()
        defer { lock.unlock() }
        guard task == nil else { return }
        let payments = PaymentManager.shared.currentPayments()
        task = Task {
            for await state in await payments.purchase.sessionStates() {
                if Task.isCancelled { break }
                let isActive = state.isActive
                Log.debug("[IAP][SessionState] active=\(isActive)")
                gPaymentSessionStateDispatchFn?(isActive)
            }
        }
    }

    func stop() {
        lock.lock()
        defer { lock.unlock() }
        task?.cancel()
        task = nil
    }
}

@_cdecl("swift_set_payment_session_state_streaming")
public func setPaymentSessionStateStreaming(_ enabled: Bool) {
    if enabled {
        PaymentSessionStateStreamer.shared.start()
    } else {
        PaymentSessionStateStreamer.shared.stop()
    }
}

// TODO: Remove this
// The Payment SDK maps `Product.offers` as empty, so localized prices come from StoreKit instead,
// keyed by the same product ids. Any failure yields an empty map and prices fall back to "".
private func storeKitPrices(for productIds: [String]) async -> [String: String] {
    guard !productIds.isEmpty else { return [:] }
    Log.debug("[IAP][StoreKit] price lookup requesting: \(productIds.joined(separator: ", "))")
    do {
        let products = try await StoreKit.Product.products(for: productIds)
        Log.debug("[IAP][StoreKit] price lookup returned \(products.count) product(s)")
        var prices: [String: String] = [:]
        for p in products {
            Log.debug("[IAP][StoreKit]   id=\(p.id) price=\(p.displayPrice)")
            prices[p.id] = p.displayPrice
        }
        return prices
    } catch {
        Log.debug("[IAP][StoreKit] price lookup FAILED: \(error.localizedDescription)")
        return [:]
    }
}

private func iapPlanType(for planId: String?) -> IapPlanType? {
    guard let planId else { return nil }
    if planId.hasPrefix("bundle") { return .bundle }
    if planId.hasPrefix("pass") { return .pass }
    return nil
}

private func encodeIapError(_ message: String) -> String {
    if let data = try? JSONEncoder().encode(IapError(error: message)),
       let json = String(data: data, encoding: .utf8)
    {
        return json
    }
    return "{\"error\":\"Unknown error\"}"
}

/// Run async `work` and block the calling thread until it finishes. Safe because Rust invokes the
/// @_cdecl entry points via napi's `spawn_blocking`, never on the Electron main thread.
private func runBlocking(default fallback: String, _ work: @escaping () async -> String) -> String {
    let semaphore = DispatchSemaphore(value: 0)
    var result = fallback
    Task {
        result = await work()
        semaphore.signal()
    }
    semaphore.wait()
    return result
}

private func buildIapPlansJSON(_ payments: Payments) async -> String {
    do {
        let products = try await payments.products.all()
        Log.debug("[IAP] products.all() returned \(products.count) product(s)")
        for product in products {
            Log.debug("""
            [IAP]   product id=\(product.id) \
            planId=\(String(describing: product.planId)) \
            title=\(product.title) \
            -> mappedType=\(String(describing: iapPlanType(for: product.planId)))
            """)
        }
        let prices = await storeKitPrices(for: products.map(\.id))
        // Drop products whose plan we don't recognize (renderer expects pass + bundle).
        let plans: [IapPlan] = products.compactMap { product in
            guard let planType = iapPlanType(for: product.planId) else { return nil }
            return IapPlan(
                id: product.id,
                displayName: product.title,
                displayPrice: prices[product.id] ?? product.offers.first ?? "",
                planType: planType
            )
        }
        let data = try JSONEncoder().encode(plans)
        guard let json = String(data: data, encoding: .utf8) else {
            return encodeIapError("Failed to encode plans")
        }
        return json
    } catch {
        Log.debug("swift_fetch_iap_plans error: \(error.localizedDescription)")
        return encodeIapError(error.localizedDescription)
    }
}

@_cdecl("swift_fetch_iap_plans")
public func fetchIAPPlans() -> UnsafeMutablePointer<CChar> {
    let payments = PaymentManager.shared.currentPayments()
    return strdup(runBlocking(default: encodeIapError("Unknown fetch error")) {
        await buildIapPlansJSON(payments)
    })
}

private struct IapPurchaseOutcome: Codable {
    let status: String
    let message: String?
}

private func encodePurchaseOutcome(status: String, message: String? = nil) -> String {
    if let data = try? JSONEncoder().encode(IapPurchaseOutcome(status: status, message: message)),
       let json = String(data: data, encoding: .utf8)
    {
        return json
    }
    return "{\"status\":\"error\",\"message\":\"Unknown error\"}"
}

private func isCancellation(_ error: Error) -> Bool {
    let iapError: PaymentCoreFFI.IapError? = if let paymentError = error as? PaymentError, case let .store(inner) = paymentError {
        inner as? PaymentCoreFFI.IapError
    } else {
        error as? PaymentCoreFFI.IapError
    }
    guard let iapError else { return false }
    return iapError == .Cancelled
}

private func purchaseOutcome(for error: Error) -> String {
    if isCancellation(error) {
        return encodePurchaseOutcome(status: "cancelled")
    }
    let description = error.localizedDescription
    Log.debug("swift_purchase_iap_plan error: \(description)")
    return encodePurchaseOutcome(status: "error", message: description)
}

@_cdecl("swift_purchase_iap_plan")
public func purchaseIAPPlan(_ productIdPtr: UnsafePointer<CChar>) -> UnsafeMutablePointer<CChar> {
    let productId = String(cString: productIdPtr)
    let payments = PaymentManager.shared.currentPayments()
    return strdup(runBlocking(default: encodePurchaseOutcome(status: "error", message: "Unknown purchase error")) {
        do {
            let terminal = try await payments.purchase.product(id: productId)
            if case let .failure(error) = terminal {
                throw error
            }
            return encodePurchaseOutcome(status: "success")
        } catch {
            return purchaseOutcome(for: error)
        }
    })
}
