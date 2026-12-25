// swift-tools-version:6.0
// ChromaKit is what the app and the plug-in share: the engine in Swift's terms, patches, and
// reading a picture. Nothing in it draws or opens the speakers. ChromaUnit is the plug-in without its
// window: the Audio Unit that a host such as Logic plays. ChromaInside is Chromesthesia inside another program of ours,
// ChromaGlass, and plate-player tries it as ChromaGlass would. The app links neither.
import PackageDescription

let package = Package(
  name: "ChromaKit",
  platforms: [.iOS(.v18), .macOS(.v15)],
  products: [.library(name: "ChromaKit", targets: ["ChromaKit"]), .library(name: "ChromaUnit", targets: ["ChromaUnit"]),
    .library(name: "ChromaInside", targets: ["ChromaInside"])],
  dependencies: [.package(path: "../../core")],
  targets: [
    .target(name: "ChromaKit", dependencies: [.product(name: "ChromaCore", package: "core")], resources: [.process("Resources")]),
    .target(name: "ChromaUnit", dependencies: ["ChromaKit"]),
    .target(name: "ChromaInside", dependencies: ["ChromaKit"]),
    .executableTarget(name: "plate-player", dependencies: ["ChromaInside"]),
    .testTarget(name: "ChromaKitTests", dependencies: ["ChromaKit"]),
    .testTarget(name: "ChromaUnitTests", dependencies: ["ChromaUnit"]),
    .testTarget(name: "ChromaInsideTests", dependencies: ["ChromaInside"]),
  ]
)
