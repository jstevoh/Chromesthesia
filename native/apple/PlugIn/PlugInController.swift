import ChromaKit
import ChromaUnit
import CoreAudioKit
import SwiftUI

/// What the host opens: it makes the instrument, and shows its window when asked for one. The order of the two is the
/// host's choice.
public final class PlugInController: AUViewController, AUAudioUnitFactory {
  private var unit: ChromaUnit?
  private var isShown = false

  public nonisolated func createAudioUnit(with description: AudioComponentDescription) throws -> AUAudioUnit {
    let unit = try ChromaUnit(componentDescription: description)
    DispatchQueue.main.async { MainActor.assumeIsolated { self.take(unit) } }
    return unit
  }

  private func take(_ unit: ChromaUnit) {
    self.unit = unit
    if isViewLoaded { show() }
  }

  #if os(macOS)
  public override func loadView() { view = NSView(frame: NSRect(x: 0, y: 0, width: 980, height: 560)) }
  #endif

  public override func viewDidLoad() {
    super.viewDidLoad()
    preferredContentSize = CGSize(width: 980, height: 560)
    show()
  }

  private func show() {
    guard let unit, !isShown else { return }
    isShown = true
    unit.onSize { [weak self] size in DispatchQueue.main.async { MainActor.assumeIsolated { self?.preferredContentSize = size } } }
    let root = PlugInView(unit: unit)
    #if os(macOS)
    let host = NSHostingController(rootView: root)
    host.sizingOptions = [] // the host's window has the say
    host.view.appearance = NSAppearance(named: .darkAqua) // a host in light colours gave black words on the dark panel
    #else
    let host = UIHostingController(rootView: root)
    host.overrideUserInterfaceStyle = .dark
    #endif
    addChild(host)
    host.view.frame = view.bounds
    #if os(macOS)
    host.view.autoresizingMask = [.width, .height]
    view.addSubview(host.view)
    #else
    host.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    view.addSubview(host.view)
    host.didMove(toParent: self)
    #endif
  }
}
