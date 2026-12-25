import ChromaKit
import Foundation

/// The controls, for a program that draws its own: ChromaGlass's panels are a web page, which talks to its app in JSON. So all
/// that goes in and out here is JSON's own kinds. A number's `address` is the plug-in's, the same for good.
extension Chromesthesia {
  /// What there is to choose from and to move. It never changes while the program runs.
  nonisolated(unsafe) public static let layout: [String: Any] = [
    "patches": Patch.shipped.map { ["id": $0.id, "name": $0.name, "about": $0.about, "group": $0.group] },
    "drones": Drone.shipped.map { ["id": $0.id, "name": $0.name, "about": $0.about, "kind": $0.kind.rawValue] },
    "controls": Control.all.map { control in
      var one: [String: Any] = ["address": control.address, "name": control.name, "group": control.group, "unit": control.unit.rawValue,
        "min": control.range.lowerBound, "max": control.range.upperBound, "byEar": control.byEar]
      one["words"] = control.words
      return one
    },
  ]

  /// As it is now. `values` has every control's number and what to write beside it, by its address.
  public var state: [String: Any] {
    let (patch, drone, formulas, isPlaying) = now.withLock { ($0.patch, $0.drone, $0.formulas, $0.isPlaying) }
    let values = Control.all.map { control in
      let value = engine[control.parameter, control.places.lowerBound]
      return (String(control.address), ["value": value, "said": control.said(value)] as [String: Any])
    }
    var state: [String: Any] = ["playing": isPlaying, "patch": patch.id, "name": patch.name, "formulas": formulas, "exposes": plate.exposes, "values": Dictionary(uniqueKeysWithValues: values)]
    state["drone"] = drone?.id
    return state
  }

  /// One wish of the page. Returns what to tell the person when it can't be had, or nil.
  ///
  ///     {"do": "play"}  {"do": "stop"}  {"do": "patch", "id": …}  {"do": "drone", "id": …}  {"do": "set", "address": …, "value": …}
  ///     {"do": "formula", "axis": 0 or 1, "text": …}  {"do": "open", "text": a patch file's text, or a patch's link}
  ///     {"do": "expose", "on": true or false}, whether a dark plate is brought up
  public func take(_ message: [String: Any]) -> String? {
    let id = message["id"] as? String, text = message["text"] as? String
    switch message["do"] as? String {
    case "play": play()
    case "stop": stop()
    case "patch":
      guard let patch = Patch.shipped.first(where: { $0.id == id }) else { return "There is no such patch." }
      load(patch)
    case "drone":
      guard let drone = Drone.shipped.first(where: { $0.id == id }) else { return "There is no such drone." }
      play(drone)
    case "set":
      guard let address = (message["address"] as? NSNumber)?.uint64Value, let control = Control.byAddress[address],
        let value = (message["value"] as? NSNumber)?.doubleValue, value.isFinite
      else { return "There is no such control." }
      let held = min(control.range.upperBound, max(control.range.lowerBound, value))
      if let slot = EffectSlot.all.first(where: { $0.chooser == control.parameter }) { engine.choose(Int(held), in: slot) }
      else { engine.together { for place in control.places { engine[control.parameter, place] = held } } }
    case "expose":
      guard let on = message["on"] as? Bool else { return "Say whether it is on." }
      plate.exposes = on
    case "formula":
      guard let text, let axis = (message["axis"] as? NSNumber).flatMap({ Engine.Axis(rawValue: $0.int32Value) }) else { return "There is no such path." }
      do throws(Engine.FormulaError) { try setFormula(text, for: axis) } catch { return error.why }
    case "open":
      guard let text else { return PatchFile.Problem.notAPatch.words }
      do throws(PatchFile.Problem) {
        let file = text.drop(while: \.isWhitespace).hasPrefix("{") ? try PatchFile(data: Data(text.utf8)) : try PatchFile(link: text)
        load(file.patch)
      } catch { return error.words }
    default: return "Chromesthesia doesn't know how to do that."
    }
    return nil
  }
}
