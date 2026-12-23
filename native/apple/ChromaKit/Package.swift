// swift-tools-version:6.0
// What the app and, later, the AUv3 plug-in share: the engine in Swift's terms, patches, and
// reading a picture. Nothing here draws or opens the speakers.
import PackageDescription

let package = Package(
  name: "ChromaKit",
  platforms: [.iOS(.v18), .macOS(.v15)],
  products: [.library(name: "ChromaKit", targets: ["ChromaKit"])],
  dependencies: [.package(path: "../../core")],
  targets: [
    .target(name: "ChromaKit", dependencies: [.product(name: "ChromaCore", package: "core")], resources: [.process("Resources")]),
    .testTarget(name: "ChromaKitTests", dependencies: ["ChromaKit"]),
  ]
)
