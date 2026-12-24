// swift-tools-version:6.0
import PackageDescription

let package = Package(
  name: "ChromaCore",
  platforms: [.iOS(.v18), .macOS(.v15)],
  products: [.library(name: "ChromaCore", targets: ["ChromaCore"])],
  targets: [.target(name: "ChromaCore", path: ".", exclude: ["tools", "CMakeLists.txt"], sources: ["src"], publicHeadersPath: "include")],
  cxxLanguageStandard: .cxx20
)
