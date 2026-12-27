import Foundation

/// The sound the app was left on, to open on again, as the web does (src/patch/deviceStore.ts).
public struct LastSound {
  /// The patch as it was loaded or saved, so that the app still knows what was changed since.
  public let patch: Patch
  /// The same with every control as it was left.
  public let sound: Patch
  /// The device's own settings, which no patch has.
  public let device: [String: Double]

  public init(patch: Patch, sound: Patch, device: [String: Double]) {
    self.patch = patch
    self.sound = sound
    self.device = device
  }

  /// Read as carefully as a patch file: an app of another version may have written it. What
  /// makes no sense is left out and the rest still loads.
  public init?(data: Data) {
    guard let all = OutsideJSON.read(data) as? [String: Any], let id = all["id"] as? String,
      let left = try? PatchFile(json: all["sound"])
    else { return nil }
    let shipped = Patch.shipped.first { $0.id == id }
    func made(_ file: PatchFile) -> Patch {
      Patch(id: id, name: shipped?.name ?? file.name, about: shipped?.about ?? "", trim: shipped?.trim, fields: file.fields)
    }
    sound = made(left)
    patch = (try? PatchFile(json: all["patch"])).map(made) ?? made(left)
    device = (all["device"] as? [String: Any] ?? [:]).compactMapValues { ($0 as? NSNumber).map(\.doubleValue).flatMap { $0.isFinite ? $0 : nil } }
  }

  public func data() throws -> Data {
    func file(_ patch: Patch) -> [String: Any] { ["app": "chromesthesia", "version": PatchFormat.web.version, "name": patch.name, "data": patch.fields] }
    return try JSONSerialization.data(withJSONObject: ["id": patch.id, "patch": file(patch), "sound": file(sound), "device": device] as [String: Any])
  }
}

extension Engine {
  /// The device's own settings: the volume and the limiter's ceiling.
  public var device: [String: Double] {
    get { Dictionary(uniqueKeysWithValues: Self.deviceKeys.map { ($0, self[.named($0)]) }) }
    set { for key in Self.deviceKeys { if let value = newValue[key] { self[.named(key)] = value } } }
  }
}
