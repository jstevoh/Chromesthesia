import ChromaCore
import Compression
import Foundation

/// What the web app says of its saved format, made from its source by scripts/native/resources.mjs.
struct PatchFormat: Decodable, Sendable {
  let version: Int
  /// The web app's address, which every link starts with.
  let page: String
  /// The settings, in the order a link holds them.
  let order: [String]
  /// The names inside a setting that is a group, or a list of groups, in a link's order.
  let nested: [String: [String]]
  /// By the engine's name for them: a voice's steps are "droneSequencerVoices.steps".
  let switches: Set<String>
  /// The settings that may be null: "no Rack", "no preset chosen".
  let nullable: Set<String>
  /// The path of a patch that has none.
  let start: [String: String]
  /// The dB for a patch made from none of the shipped ones.
  let plainTrim: Double
  /// Shipped patches that have another name now, by the one that patches and links were saved under.
  let renamed: [String: String]

  static let web: PatchFormat = {
    guard let url = Bundle.module.url(forResource: "patch-format", withExtension: "json"), let data = try? Data(contentsOf: url),
      let format = try? JSONDecoder().decode(PatchFormat.self, from: data)
    else { preconditionFailure("the app is missing patch-format.json") }
    return format
  }()
}

/// A patch as a file or a link, the same ones the web app makes and opens (src/patch/patchFile.ts
/// and patchLink.ts). It may come from anyone: its size is looked at first, settings the format
/// doesn't have are dropped, and so are those the engine has a number for and can't read, and
/// paths that don't work. What only the app has (`Engine.ownKeys`) goes with the rest in a file, and last in a link,
/// where the web doesn't look. What the engine has no part for yet is kept as it came: the web app
/// reads it with care, and a part added here must do the same.
public struct PatchFile: @unchecked Sendable { // `fields` is JSON, made once and never changed
  public enum Problem: Error, Equatable {
    case tooBig, notAPatch, otherVersion, nothingToUse, noLink, damagedLink

    public var words: String {
      switch self {
      case .tooBig: "That file is too big to be a patch."
      case .notAPatch: "That isn’t a Chromesthesia patch."
      case .otherVersion: "That patch was made by a different version of Chromesthesia. Update the app, then try again."
      case .nothingToUse: "That patch has no settings this version can use."
      case .noLink: "There is no patch in that link."
      case .damagedLink: "That link is cut short or damaged. Ask for it again, or for the patch as a file."
      }
    }
  }

  public static let mostBytes = 4 * 1024 * 1024, longestName = 60
  private static let mostLetters = 16_000, mostJSON = 64_000
  /// What the app's own settings are under, at the end of a link.
  private static let ownMark = "app"
  private static let pictureStart = "data:image/jpeg;base64,"

  public let name: String
  public let fields: [String: Any]
  /// The picture it was made on, as JPEG data. A link never has one.
  public let picture: Data?
  /// How many of its settings made no sense here and were left out.
  public let leftOut: Int

  public init(_ patch: Patch, picture: Data? = nil) {
    let clean = Self.clean(patch.name)
    name = clean.isEmpty ? "Untitled" : clean
    fields = patch.fields
    self.picture = picture
    leftOut = 0
  }

  /// To play: a patch of its own, whatever others have its name.
  public var patch: Patch { Patch(id: UUID().uuidString, name: name, fields: fields) }

  // MARK: A file

  public init(data: Data) throws(Problem) {
    guard data.count <= Self.mostBytes else { throw .tooBig }
    try self.init(json: try? JSONSerialization.jsonObject(with: data))
  }

  init(json: Any?) throws(Problem) {
    let format = PatchFormat.web
    guard let file = json as? [String: Any], file["app"] as? String == "chromesthesia", let given = file["data"] as? [String: Any] else { throw .notAPatch }
    guard (file["version"] as? NSNumber)?.doubleValue == Double(format.version) else { throw .otherVersion }
    let known = Engine.ownKeys.union(format.order)
    let kept = given.filter { key, value in
      guard known.contains(key) else { return false }
      if value is NSNull { return format.nullable.contains(key) }
      if format.start[key] != nil { return Self.isFormula(value) }
      // What the menus show as chosen, "patchName" and the like, is a name or nothing.
      if key != "rack", format.nullable.contains(key) { return (value as? String).map { $0.utf16.count <= 80 } ?? false }
      return Engine.canRead(key, value)
    }
    guard !kept.isEmpty else { throw .nothingToUse }
    guard let size = try? JSONSerialization.data(withJSONObject: kept).count, size <= Self.mostJSON else { throw .tooBig }
    let clean = Self.clean(file["name"] as? String ?? "")
    name = clean.isEmpty ? "Untitled" : clean
    fields = kept
    leftOut = given.count - kept.count
    if let text = file["picture"] as? String, text.hasPrefix(Self.pictureStart) { picture = Data(base64Encoded: String(text.dropFirst(Self.pictureStart.count))) } else { picture = nil }
  }

  private static func isFormula(_ value: Any) -> Bool {
    guard let text = value as? String, text.utf16.count <= 2000 else { return false }
    return chroma_is_formula(text)
  }

  /// The file, spaced out so that a person can read it.
  public func data() throws -> Data {
    var file: [String: Any] = ["app": "chromesthesia", "version": PatchFormat.web.version, "name": name, "data": fields]
    if let picture { file["picture"] = Self.pictureStart + picture.base64EncodedString() }
    return try JSONSerialization.data(withJSONObject: file, options: [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes])
  }

  /// "Night Drive" becomes `Night Drive.chromesthesia.json`, without what file systems refuse.
  public var fileName: String {
    let allowed = String(name.map { "\\/:*?\"<>|".contains($0) ? "-" : $0 }.drop { $0 == "." })
    return "\(allowed.isEmpty ? "patch" : allowed).chromesthesia.json"
  }

  /// A name fit to show and to save under: no control or direction-changing characters.
  public static func clean(_ name: String) -> String {
    let odd: Set<UInt32> = [0x200E, 0x200F, 0xFEFF, 0x2028, 0x2029]
    let spaced = String(String.UnicodeScalarView(name.unicodeScalars.prefix(1000).map { one in
      let isOdd = one.properties.generalCategory == .control || odd.contains(one.value) || (0x202A...0x202E).contains(one.value) || (0x2066...0x2069).contains(one.value)
      return isOdd || one.properties.isWhitespace ? " " : one
    }))
    let single = spaced.split(separator: " ").joined(separator: " ")
    return String(String.UnicodeScalarView(single.unicodeScalars.prefix(longestName))).trimmingCharacters(in: .whitespaces)
  }

  // MARK: A link

  /// Reads the first patch link in a text, which may be a whole message.
  public init(link text: String) throws(Problem) {
    guard let mark = text.range(of: "#patch=") else { throw .noLink }
    let rest = text[mark.upperBound...].prefix(Self.mostLetters), version = rest.prefix { $0.isASCII && $0.isNumber }
    guard !version.isEmpty, rest.dropFirst(version.count).first == "." else { throw .damagedLink }
    guard Int(version) == PatchFormat.web.version else { throw .otherVersion }
    // The z at the end shows that the link arrived whole.
    let letters = rest.dropFirst(version.count + 1).prefix { $0.isASCII && ($0.isLetter || $0.isNumber || $0 == "-" || $0 == "_") }
    guard letters.count > 1, letters.last == "z", let packed = Self.bytes(letters.dropLast()), let json = Self.unpacked(packed),
      let all = try? JSONSerialization.jsonObject(with: json) as? [Any], !all.isEmpty
    else { throw .damagedLink }
    let format = PatchFormat.web
    var fields: [String: Any] = [:]
    var values = all.dropFirst()
    let own = (values.last as? [String: Any])?[Self.ownMark] as? [String: Any]
    if own != nil { values.removeLast() }
    for (key, value) in zip(format.order, values) {
      // null is a setting that wasn't sent, but for those that may be null.
      if !(value is NSNull) || format.nullable.contains(key) { fields[key] = Self.named(value, format.nested[key]) }
    }
    for (key, value) in own ?? [:] where Engine.ownKeys.contains(key) { fields[key] = value }
    try self.init(json: ["app": "chromesthesia", "version": format.version, "name": all[0], "data": fields])
  }

  /// The link: the values in a fixed order without their names, deflated, all after the #,
  /// which a browser doesn't send to the server.
  public func link() -> URL? {
    let format = PatchFormat.web
    var values: [Any] = [name] + format.order.map { Self.flat(fields[$0], format.nested[$0]) }
    // Only what is not where it starts, so that a patch without any has the web's very link.
    let own = Engine.ownKeys.compactMap { key in fields[key].flatMap { Engine.isUsual(key, $0) ? nil : (key, Self.flat($0)) } }
    if !own.isEmpty { values.append([Self.ownMark: Dictionary(uniqueKeysWithValues: own)]) }
    guard let json = try? JSONSerialization.data(withJSONObject: values, options: .withoutEscapingSlashes), let packed = Self.packed(json) else { return nil }
    let letters = packed.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    return URL(string: "\(format.page)#patch=\(format.version).\(letters)z")
  }

  /// A group becomes its values in order, a list of groups a list of those.
  private static func flat(_ value: Any?, _ names: [String]? = nil) -> Any {
    switch value {
    case let list as [Any]: return list.map { flat($0, names) }
    case let group as [String: Any]:
      guard let names else { return group.mapValues { flat($0) } }
      return names.map { flat(group[$0], $0 == "adsr" ? PatchFormat.web.nested["adsr"] : nil) }
    case let number as NSNumber where !number.isSwitch: return number.sixDigits
    case let other?: return other
    case nil: return NSNull()
    }
  }

  private static func named(_ value: Any, _ names: [String]?) -> Any {
    guard let names, let list = value as? [Any] else { return value }
    if list.first is [Any] { return list.prefix(64).map { named($0, names) } }
    var group: [String: Any] = [:]
    for (name, one) in zip(names, list) where !(one is NSNull) { group[name] = name == "adsr" ? named(one, PatchFormat.web.nested["adsr"]) : one }
    return group
  }

  private static func bytes(_ letters: Substring) -> Data? {
    let plain = letters.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
    return Data(base64Encoded: plain + String(repeating: "=", count: (4 - plain.count % 4) % 4))
  }

  // Apple's ZLIB is deflate with nothing around it, as in the web's links.
  static func packed(_ json: Data) -> Data? { through(compression_encode_buffer, json, most: mostJSON) }
  /// Only so many bytes out: a few letters can unfold into gigabytes.
  static func unpacked(_ data: Data) -> Data? { through(compression_decode_buffer, data, most: mostJSON) }
  private typealias Coder = (UnsafeMutablePointer<UInt8>, Int, UnsafePointer<UInt8>, Int, UnsafeMutableRawPointer?, compression_algorithm) -> Int
  private static func through(_ coder: Coder, _ from: Data, most: Int) -> Data? {
    guard !from.isEmpty else { return nil }
    let size = most + 1, to = UnsafeMutablePointer<UInt8>.allocate(capacity: size)
    defer { to.deallocate() }
    let written = [UInt8](from).withUnsafeBufferPointer { coder(to, size, $0.baseAddress!, $0.count, nil, COMPRESSION_ZLIB) }
    return written > 0 && written < size ? Data(bytes: to, count: written) : nil
  }
}

extension NSNumber {
  /// true or false, not a number that happens to be 1 or 0.
  var isSwitch: Bool { CFGetTypeID(self) == CFBooleanGetTypeID() }
  /// Six digits, as in the web's links: evolution leaves seventeen.
  fileprivate var sixDigits: NSNumber { NSDecimalNumber(string: String(format: "%.6g", doubleValue), locale: Locale(identifier: "en_US_POSIX")) }
}
