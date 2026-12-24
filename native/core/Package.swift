// swift-tools-version:6.0
import PackageDescription

// Always optimised, as `npm run check:native-sound` measures it. A debug build otherwise plays
// First Light on two to three times the processor, and a busy simulator falls behind its tests.
let package = Package(
  name: "ChromaCore",
  platforms: [.iOS(.v18), .macOS(.v15)],
  products: [.library(name: "ChromaCore", targets: ["ChromaCore"])],
  targets: [.target(name: "ChromaCore", path: ".", exclude: ["tools", "CMakeLists.txt"], sources: ["src"], publicHeadersPath: "include",
                    cxxSettings: [.unsafeFlags(["-O3"])])],
  cxxLanguageStandard: .cxx20
)
