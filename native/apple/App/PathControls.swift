import ChromaKit
import SwiftUI

/// The way the points move over the picture: paths to tap, one of your own to make, how fast and how large,
/// and the two equations behind it all.
///
/// The app had the formulas alone, at the end of the Sound page. The first person to try it took the four sound
/// modes for all the choice there was and asked for more scan modes (2.86), so this has a page of its own, and
/// each path is drawn, because "Trefoil Knot" says little until it is seen.
struct PathControls: View {
  @Environment(Synth.self) private var synth
  @State private var book = PathBook.own
  @State private var showsAll = false
  @State private var writes = false

  private let columns = [GridItem(.adaptive(minimum: 76), spacing: 8)]

  var body: some View {
    let now = synth.formulas
    paths(now, ScanPath.playing(now, among: book.shelf.paths))
    if showsAll {
      ForEach(ScanPath.grouped(book.shelf.paths), id: \.kind) { group in
        Section(group.kind) { grid(group.paths, now) }
      }
    }
    Section("Movement") {
      Dial("Speed", "scanSpeed", 0...5, .times)
      Dial("Size", "scanScale", 0.1...3, .times)
      Toggle("On the beat", isOn: synth.toggle("isSequencerEnabled"))
      Dial("Tempo", "bpm", 40...240, .beats)
    }
  }

  private func paths(_ now: [String], _ playing: ScanPath?) -> some View {
    let isMade = book.maker.formulas == now
    return Section {
      make(isMade)
      if book.isMaking { MakerControls(book: book) }
      write
      if writes {
        Formula("Across (x)", .x)
        Formula("Down (y)", .y)
        // Word for word: as Markdown its two stars were taken for italics, and the example lost them.
        Text(verbatim: "t is the time and i the point’s number out of n. w and h are the picture’s width and height. Try w/2 + cos(t + i)*w*0.4").font(.caption).foregroundStyle(.secondary)
      }
      if isMade || playing == nil {
        Button("Save This Path", systemImage: "square.and.arrow.down") { book.isNaming = true }
          .foregroundStyle(Color.lilac).buttonStyle(.plain).frame(maxWidth: .infinity, minHeight: 44, alignment: .leading).disabled(!canSave)
          .accessibilityIdentifier("save-path")
      }
      if let playing, playing.kind == ScanPath.yours {
        Button("Delete “\(playing.name)”", systemImage: "trash", role: .destructive) { book.delete(playing) }
          .buttonStyle(.plain).foregroundStyle(.red).frame(maxWidth: .infinity, minHeight: 44, alignment: .leading).accessibilityIdentifier("delete-path")
      }
      grid(first(now, playing), now)
      more
    } header: { Text("Scan path") } footer: { Text(says(playing)).accessibilityIdentifier("path-about") }
  }

  /// The owner looked for the equations beside the maker, not at the end of the page where they stood.
  private var write: some View {
    Button { writes.toggle() } label: {
      HStack(spacing: 12) {
        Image(systemName: "function").font(.title3).frame(width: 72, height: 41).background(.black.opacity(0.35), in: RoundedRectangle(cornerRadius: 6)).accessibilityHidden(true)
        VStack(alignment: .leading, spacing: 2) {
          Text("Write your own").font(.body.weight(.medium))
          Text("An equation for each direction").font(.caption).foregroundStyle(.secondary)
        }
        Spacer(minLength: 0)
        Image(systemName: writes ? "chevron.up" : "chevron.down").foregroundStyle(Color.lilac).accessibilityHidden(true)
      }
      .frame(minHeight: 48).contentShape(Rectangle())
    }
    .buttonStyle(.plain).accessibilityLabel("Write your own path").accessibilityValue(writes ? "Open" : "Closed").accessibilityIdentifier("write-path")
  }

  private var more: some View {
    Button(showsAll ? "Show fewer" : "Show all \(ScanPath.shipped.count + book.shelf.paths.count) paths") { showsAll.toggle() }
      .buttonStyle(.plain).foregroundStyle(Color.lilac).frame(maxWidth: .infinity, minHeight: 44, alignment: .leading).contentShape(Rectangle())
      .accessibilityIdentifier("all-paths")
  }

  private func grid(_ paths: [ScanPath], _ now: [String]) -> some View {
    LazyVGrid(columns: columns, spacing: 8) { ForEach(paths) { tile($0, now) } }.padding(.vertical, 4)
  }

  private func says(_ playing: ScanPath?) -> String {
    if let trouble = book.trouble { return trouble }
    guard let playing, !playing.about.isEmpty else { return "How the points move over the picture." }
    return "\(playing.name): \(playing.about)"
  }

  /// Two good formulas: half a formula being typed is nothing to keep.
  private var canSave: Bool { synth.formulaTrouble.allSatisfy { $0 == nil } }

  /// What stands before "Show all": the patch's own path, which is the way back from trying others; the one
  /// that plays, if it is none of these; the person's; and a few of ours.
  private func first(_ now: [String], _ playing: ScanPath?) -> [ScanPath] {
    let its = [synth.patch.formula(.x), synth.patch.formula(.y)]
    var all = [ScanPath(name: ScanPath.playing(its, among: book.shelf.paths)?.name ?? "The patch’s own", kind: "Patch", x: its[0], y: its[1])]
    for path in book.shelf.paths + ScanPath.few where !all.contains(where: { $0.formulas == path.formulas }) { all.append(path) }
    if !all.contains(where: { $0.formulas == now }) { all.insert(ScanPath(name: playing?.name ?? "Custom", kind: "Playing", x: now[0], y: now[1]), at: 1) }
    return all
  }

  /// Plays the made path and opens its sliders; tapped again while it plays, it closes them. Nothing else may open or
  /// close them: they stand above the equations, and when they went away at the first letter typed, because the path
  /// was no longer a made one, the equation being typed jumped off an iPhone's screen.
  private func make(_ isMade: Bool) -> some View {
    Button {
      if book.isMaking && isMade { return book.isMaking = false }
      book.isMaking = true
      synth.play(book.maker.formulas)
    } label: {
      HStack(spacing: 12) {
        PathDrawing(formulas: book.maker.formulas).frame(width: 72, height: 41).background(.black.opacity(0.35), in: RoundedRectangle(cornerRadius: 6))
        VStack(alignment: .leading, spacing: 2) {
          Text("Make your own").font(.body.weight(.medium))
          Text("A shape and a few sliders").font(.caption).foregroundStyle(.secondary)
        }
        Spacer(minLength: 0)
        Image(systemName: book.isMaking ? "chevron.up" : "chevron.down").foregroundStyle(Color.lilac).accessibilityHidden(true)
      }
      .frame(minHeight: 48).contentShape(Rectangle())
    }
    .buttonStyle(.plain).accessibilityLabel("Make your own path").accessibilityValue(book.isMaking ? "Open" : "Closed").accessibilityAddTraits(isMade ? .isSelected : []).accessibilityIdentifier("make-path")
  }

  private func tile(_ path: ScanPath, _ now: [String]) -> some View {
    let isOn = path.formulas == now
    return Button {
      // One that came out of the maker goes back there, with its sliders as they were.
      if let maker = path.maker, maker.formulas == path.formulas { book.maker = maker }
      synth.play(path.formulas)
    } label: {
      VStack(spacing: 4) {
        PathDrawing(formulas: path.formulas).aspectRatio(16 / 9, contentMode: .fit)
        Text(path.name).font(.caption).lineLimit(2, reservesSpace: true).multilineTextAlignment(.center).minimumScaleFactor(0.85)
      }
      .padding(6).frame(maxWidth: .infinity)
      .background(.white.opacity(isOn ? 0.14 : 0.05), in: RoundedRectangle(cornerRadius: 10))
      .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(isOn ? Color.lilac : .clear, lineWidth: 2))
      .contentShape(Rectangle())
    }
    .buttonStyle(.plain).accessibilityLabel(path.name).accessibilityHint(path.about).accessibilityAddTraits(isOn ? .isSelected : [])
    .accessibilityIdentifier("path-\(path.name)")
  }
}

/// Asks for a path's name. It belongs around the list, never on one of its rows: a list makes a row only when it
/// comes near the screen, and a prompt on a row that isn't there never opens. It sat on "Show all", which the
/// maker's sliders push 150 points below an iPad mini's screen, so "Save This Path" did nothing at all.
struct PathNaming: ViewModifier {
  @Environment(Synth.self) private var synth
  @Bindable private var book = PathBook.own
  @State private var typed = ""

  func body(content: Content) -> some View {
    content
      .alert("Save this path", isPresented: $book.isNaming) {
        TextField(book.shelf.nextName, text: $typed)
        Button("Save") { book.save(synth.formulas, as: typed) }
        Button("Cancel", role: .cancel) {}
      } message: { Text("A path of yours with the same name is replaced.") }
      .onChange(of: book.isNaming) { if book.isNaming { typed = "" } }
  }
}

/// The shape and its sliders. Each change plays at once.
private struct MakerControls: View {
  @Environment(Synth.self) private var synth
  let book: PathBook

  var body: some View {
    Picker("Shape", selection: part(\.shape)) { ForEach(PathMaker.Shape.allCases, id: \.self) { Text($0.name).tag($0) } }
      .tint(.lilac).accessibilityIdentifier("path-shape")
    if let detail = book.maker.shape.detail {
      Stepper(value: part(\.detail), in: detail.range) {
        HStack { Text(detail.name); Spacer(); Text("\(min(max(book.maker.detail, detail.range.lowerBound), detail.range.upperBound))").foregroundStyle(.secondary).monospacedDigit() }
      }
      .accessibilityIdentifier("path-detail")
    }
    slider("Width", \.width, 0.1...1)
    slider("Height", \.height, 0.1...1)
    slider("Spread of the points", \.spread, 0...1)
    slider("Wobble", \.wobble, 0...1)
    Toggle("Backwards", isOn: part(\.backwards))
  }

  private func part<T: Sendable>(_ path: WritableKeyPath<PathMaker, T> & Sendable) -> Binding<T> {
    Binding { book.maker[keyPath: path] } set: { value in
      book.maker[keyPath: path] = value
      synth.play(book.maker.formulas)
    }
  }
  private func slider(_ name: String, _ path: WritableKeyPath<PathMaker, Double> & Sendable, _ range: ClosedRange<Double>) -> some View {
    let shown = "\(Int((book.maker[keyPath: path] * 100).rounded())) %"
    return VStack(alignment: .leading, spacing: 4) {
      HStack { Text(name); Spacer(); Text(shown).foregroundStyle(.secondary).monospacedDigit() }.accessibilityHidden(true)
      Slider(value: part(path), in: range) { Text(name) }.labelsHidden().accessibilityValue(shown).accessibilityIdentifier("path-\(name)")
    }
  }
}

/// A path as it looks: sixteen points, and where each has just been.
struct PathDrawing: View {
  let formulas: [String]

  var body: some View {
    let trail = Self.trail(formulas)
    Canvas { canvas, size in
      let inset: CGFloat = 3, wide: CGFloat = size.width - 6, high: CGFloat = size.height - 6
      func dot(_ p: CGPoint, _ r: CGFloat) -> Path {
        let x: CGFloat = inset + p.x * wide, y: CGFloat = inset + p.y * high
        return Path(ellipseIn: CGRect(x: x - r, y: y - r, width: 2 * r, height: 2 * r))
      }
      for (m, row) in trail.dropLast().enumerated() {
        var faint = Path()
        for p in row where inside(p) { faint.addPath(dot(p, 0.9)) }
        canvas.fill(faint, with: .color(.lilac.opacity(0.65 * Double(m + 1) / Double(trail.count))))
      }
      var points = Path()
      for p in trail.last ?? [] where inside(p) { points.addPath(dot(p, 1.7)) }
      canvas.fill(points, with: .color(.white))
    }
    .accessibilityHidden(true)
  }
  /// The engine holds a point that leaves the picture at its edge. Drawn there it would look like part of the shape.
  private func inside(_ p: CGPoint) -> Bool { (0...1).contains(p.x) && (0...1).contains(p.y) }

  /// Worked out once for each path, because a page of them is drawn again at every tap.
  @MainActor private static var known: [[String]: [[CGPoint]]] = [:]
  @MainActor private static func trail(_ formulas: [String]) -> [[CGPoint]] {
    if let trail = known[formulas] { return trail }
    if known.count > 200 { known = [:] } // the maker's sliders make a new one at every step
    let trail = ScanPath.trail(formulas)
    known[formulas] = trail
    return trail
  }
}

/// A formula to type.
private struct Formula: View {
  @Environment(Synth.self) private var synth
  let name: String, axis: Engine.Axis
  /// What was typed stays as typed: putting `Math.` in while someone writes would throw the cursor to the end.
  @State private var typed: String?
  init(_ name: String, _ axis: Engine.Axis) { self.name = name; self.axis = axis }

  var body: some View {
    let i = Int(axis.rawValue)
    VStack(alignment: .leading, spacing: 4) {
      Text(name)
      TextField(name, text: Binding {
        if let typed, ScanPath.spelled(typed) == synth.formulas[i] { typed } else { synth.formulas[i] }
      } set: {
        typed = $0
        synth.setFormula(ScanPath.spelled($0), axis: axis)
      }, axis: .vertical)
        .labelsHidden().font(.callout.monospaced()).autocorrectionDisabled().accessibilityIdentifier(i == 0 ? "formula-x" : "formula-y")
        #if os(iOS)
        .textInputAutocapitalization(.never).keyboardType(.asciiCapable)
        #endif
      if let trouble = synth.formulaTrouble[i] { Text(trouble).font(.caption).foregroundStyle(.orange).accessibilityIdentifier("formula-trouble") }
    }
  }
}

/// The person's own paths, and the maker as they left it, on this device.
@MainActor @Observable
final class PathBook {
  static let own = PathBook()
  private(set) var shelf: PathShelf
  private(set) var trouble: String?
  /// Set by "Save This Path", which is a row of the list; the prompt itself stands around the list.
  var isNaming = false
  /// Whether the maker's sliders are open.
  var isMaking = false
  var maker: PathMaker { didSet { if maker != oldValue, let data = try? JSONEncoder().encode(maker) { UserDefaults.standard.set(data, forKey: Self.place) } } }

  private static let place = "pathMaker"
  private init() {
    if CommandLine.arguments.contains("--first-visit") { UserDefaults.standard.removeObject(forKey: Self.place) } // for the UI tests
    shelf = .own()
    maker = UserDefaults.standard.data(forKey: Self.place).flatMap { try? JSONDecoder().decode(PathMaker.self, from: $0) } ?? PathMaker()
  }

  func save(_ formulas: [String], as name: String) {
    var next = shelf
    guard next.save(formulas, as: name, maker: maker) != nil else { return trouble = "There is room for \(PathShelf.most) paths. Delete one first." }
    keep(next)
  }
  func delete(_ path: ScanPath) {
    var next = shelf
    next.delete(path)
    keep(next)
  }
  private func keep(_ next: PathShelf) {
    do { try next.keep(); shelf = next; trouble = nil } catch { trouble = "It could not be saved: \(error.localizedDescription)" }
  }
}
