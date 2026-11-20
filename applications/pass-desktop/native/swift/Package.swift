// swift-tools-version: 6.2
import PackageDescription

let package = Package(
    name: "PassBridge",
    platforms: [.macOS(.v14)],
    products: [
        .library(name: "PassBridge", type: .static, targets: ["PassBridge"]),
    ],
    dependencies: [
        .package(path: "../../macOS/Packages/Core"),
        .package(url: "https://github.com/ProtonMail/payment-apple-sdk.git", exact: "1.3.1"),
    ],
    targets: [
        .target(
            name: "PassBridge",
            dependencies: [
                .product(name: "Core", package: "Core"),
                .product(name: "Payment", package: "payment-apple-sdk"),
            ],
            path: "Sources/PassBridge",
            // The bridge relies on global mutable C function-pointer state guarded by
            // external synchronization; build it in Swift 5 language mode (as it was under
            // the previous raw `swiftc` invocation) rather than Swift 6 strict concurrency.
            swiftSettings: [.swiftLanguageMode(.v5)]
        ),
    ]
)
