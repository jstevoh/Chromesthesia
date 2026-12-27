import ChromaKit
import SwiftUI
import UniformTypeIdentifiers

/// The patch browser: ours and the person's own, to search, star, play, save, open and send.
struct PatchList: View {
  private enum Shelf: String, CaseIterable { case all = "All", stars = "Favorites", yours = "Yours" }
  /// What the last tap did, and how to undo it.
  private struct Said {
    let words: String, undo: (() -> Void)?
    init(words: String, undo: (() -> Void)? = nil) { self.words = words; self.undo = undo }
  }

  @Environment(Synth.self) private var synth
  @Environment(Library.self) private var library
  @Environment(\.dismiss) private var dismiss
  @State private var search = ""
  @State private var shelf = Shelf.all
  @State private var said: Said?
  @State private var typed = ""
  @State private var isSaving = false
  @State private var renamed: Patch?
  @State private var isPasting = false
  @State private var choosesFile = false
  @State private var exported: SentPatch?
  /// The row of the sound playing now is there, and a finger has moved the list since it opened.
  @State private var seesCurrent = false
  @State private var isTheirs = false
  /// On an iPad the sheet is a card, and half of one shows four patches.
  let isWide: Bool

  private func shown(_ patches: [Patch], yours: Bool) -> [Patch] {
    patches.filter { $0.matches(search) && (shelf != .stars || library.stars.contains(star($0, yours: yours))) }
  }
  /// As in the web app's favourites, which go by name; a person's own patch has an id.
  private func star(_ patch: Patch, yours: Bool) -> String { "\(yours ? "yours" : "patch"):\(patch.id)" }

  // In pieces, because the compiler gives up on one long one.
  var body: some View {
    asked
      .fileImporter(isPresented: $choosesFile, allowedContentTypes: [.json]) { result in
        if case .success(let url) = result { said = Said(words: synth.open(url, keepingIn: library)) }
      }
      #if os(macOS)
      .fileExporter(isPresented: isSet($exported), item: exported, contentTypes: [.json], defaultFilename: exported?.fileName) { result in
        switch result {
        case .success(let url): said = Said(words: "Saved “\(url.lastPathComponent)”.")
        case .failure(let why): said = Said(words: "The file could not be saved: \(why.localizedDescription)")
        }
      }
      .frame(width: 460, height: 560)
      #else
      .presentationDetents(isWide ? [.large] : [.medium, .large])
      .presentationBackground(Color.panel)
      #endif
  }

  /// The browser with what it may ask: a name, or a link.
  private var asked: some View {
    browser
      .tint(.lilac)
      .alert("Save this sound", isPresented: $isSaving) {
        TextField(library.nextName, text: $typed)
        Button("Save") { save() }
        Button("Cancel", role: .cancel) {}
      } message: { Text("Every control as it is now. A patch of yours with the same name is replaced.") }
      .alert("Rename", isPresented: isSet($renamed), presenting: renamed) { patch in
        TextField("Name", text: $typed)
        Button("Rename") { rename(patch) }
        Button("Cancel", role: .cancel) {}
      }
      .alert("Open a link", isPresented: $isPasting) {
        TextField("Paste the link here", text: $typed)
          #if os(iOS)
          .textInputAutocapitalization(.never).keyboardType(.asciiCapable)
          #endif
          .autocorrectionDisabled()
        Button("Open") { openLink() }
        Button("Cancel", role: .cancel) {}
      }
  }
  private func isSet<T>(_ thing: Binding<T?>) -> Binding<Bool> { Binding { thing.wrappedValue != nil } set: { if !$0 { thing.wrappedValue = nil } } }

  private var browser: some View {
    NavigationStack {
      list
        .safeAreaInset(edge: .top, spacing: 0) {
          Picker("Show", selection: $shelf) { ForEach(Shelf.allCases, id: \.self) { Text($0.rawValue) } }
            .pickerStyle(.segmented).labelsHidden().padding(.horizontal, 16).padding(.vertical, 8).background(Color.panel)
        }
        .safeAreaInset(edge: .bottom, spacing: 0) { if let said { note(said) } }
        .navigationTitle("Sounds")
        #if os(iOS)
        // On top and solid: left to itself it floats over the end of the list, which shows through it.
        .searchable(text: $search, placement: .navigationBarDrawer(displayMode: .always), prompt: "Search: bells, slow, techno")
        .navigationBarTitleDisplayMode(.inline)
        .toolbarBackground(Color.panel, for: .navigationBar).toolbarBackground(.visible, for: .navigationBar)
        #else
        .searchable(text: $search, prompt: "Search: bells, slow") // the Mac's field has room for no more
        #endif
        .toolbar {
          ToolbarItem(placement: .cancellationAction) { Button("Save") { typed = isYours ? synth.patch.name : ""; isSaving = true }.accessibilityIdentifier("save") }
          ToolbarItem(placement: .automatic) { more }
          ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } }
        }
    }
  }

  private var list: some View {
    let yours: [Patch] = shown(library.patches, yours: true)
    let ours: [(group: String, patches: [Patch])] = shelf == .yours ? [] : Patch.grouped(shown(Patch.shipped, yours: false))
    return ScrollViewReader { scroll in
      List {
        if !yours.isEmpty { Section("Your patches") { ForEach(yours) { patch in row(patch, yours: true) } } }
        ForEach(ours, id: \.group) { group in
          Section(group.group) { ForEach(group.patches) { patch in row(patch, yours: false) } }
        }
      }
      .scrollContentBackground(.hidden).background(Color.panel)
      .onScrollPhaseChange { _, now in if now == .tracking || now == .interacting { isTheirs = true } }
      .task { await showCurrent(scroll) }
      .overlay { if yours.isEmpty && ours.isEmpty { nothing } }
    }
  }

  /// Opens the list at the sound playing now. Asked once, before the list had its rows, it at times stayed at the top.
  /// The Mac's list guesses how high its rows are until it has made them, and so stops short: it is asked for a second, seen or not.
  private func showCurrent(_ scroll: ScrollViewProxy) async {
    for time in 0..<20 where !isTheirs {
      if !seesCurrent || (isMac && time < 10) { scroll.scrollTo(synth.patch.id, anchor: .center) }
      do { try await Task.sleep(for: .milliseconds(100)) } catch { return }
    }
  }

  // MARK: Parts

  #if os(macOS)
  private let isMac = true
  #else
  private let isMac = false
  #endif
  private var isYours: Bool { library.patches.contains { $0.id == synth.patch.id } }

  private func row(_ patch: Patch, yours: Bool) -> some View {
    let id = star(patch, yours: yours), isStarred = library.stars.contains(id), isOn = patch.id == synth.patch.id
    return HStack(spacing: 0) {
      Button { synth.load(patch); said = nil } label: {
        HStack {
          VStack(alignment: .leading, spacing: 2) {
            Text(patch.name).font(.body.weight(.medium))
            Text(isOn && synth.isMoved ? "Changed since it was \(yours ? "saved" : "opened")" : patch.about).font(.caption).foregroundStyle(.secondary)
          }
          Spacer(minLength: 8)
          if isOn { Image(systemName: "checkmark").foregroundStyle(.tint).accessibilityHidden(true) }
        }
        .frame(minHeight: 44).contentShape(Rectangle())
      }
      .accessibilityAddTraits(isOn ? .isSelected : [])
      Button { library.setStar(!isStarred, id) } label: {
        Image(systemName: isStarred ? "star.fill" : "star").foregroundStyle(isStarred ? AnyShapeStyle(.yellow) : AnyShapeStyle(.secondary)).frame(width: 44, height: 44).contentShape(Rectangle())
      }
      .accessibilityLabel("Favorite \(patch.name)").accessibilityAddTraits(isStarred ? .isSelected : [])
      if yours {
        Menu {
          send(patch)
          Button("Rename", systemImage: "pencil") { typed = patch.name; renamed = patch }
          Button("Delete", systemImage: "trash", role: .destructive) { delete(patch) }
        } label: { Image(systemName: "ellipsis").foregroundStyle(.secondary).frame(width: 44, height: 44).contentShape(Rectangle()) }
        .menuStyle(.button).menuIndicator(.hidden).fixedSize()
        .accessibilityLabel("More for \(patch.name)")
      }
    }
    .buttonStyle(.plain)
    .id(patch.id)
    .onAppear { if patch.id == synth.patch.id { seesCurrent = true } }
    .onDisappear { if patch.id == synth.patch.id { seesCurrent = false } }
    .listRowInsets(EdgeInsets(top: 8, leading: 16, bottom: 8, trailing: 4))
    .listRowBackground(Color.row)
  }

  /// The sound playing now, to send, and a patch from elsewhere, to open.
  private var more: some View {
    Menu {
      Section("This sound") { send(synth.sound, picture: synth.picture) }
      Section("From elsewhere") {
        Button("Open a File", systemImage: "folder") { choosesFile = true }
        Button("Open a Link", systemImage: "link") { typed = ""; isPasting = true }
      }
    } label: { Image(systemName: "square.and.arrow.up") }
    .menuOrder(.fixed)
    .accessibilityLabel("Share or open").accessibilityIdentifier("share")
  }

  @ViewBuilder private func send(_ patch: Patch, picture: Picture? = nil) -> some View {
    if let link = PatchFile(patch).link() { ShareLink(item: link, subject: Text(patch.name)) { Label("Share a Link", systemImage: "link") } }
    #if os(macOS)
    Button("Save as a File…", systemImage: "square.and.arrow.down") { exported = SentPatch(patch: patch) }
    if let picture { Button("Save as a File with the Picture…", systemImage: "photo") { exported = SentPatch(patch: patch, picture: picture) } }
    #else
    ShareLink(item: SentPatch(patch: patch), preview: SharePreview(patch.name)) { Label("Share a File", systemImage: "doc") }
    if let picture { ShareLink(item: SentPatch(patch: patch, picture: picture), preview: SharePreview(patch.name)) { Label("Share a File with the Picture", systemImage: "photo") } }
    #endif
  }

  private func note(_ said: Said) -> some View {
    HStack(spacing: 0) {
      Text(said.words).font(.callout).frame(maxWidth: .infinity, alignment: .leading).padding(.vertical, 10).accessibilityIdentifier("said")
      if let undo = said.undo { Button("Undo") { undo() }.font(.callout.weight(.semibold)).padding(.horizontal, 12).frame(minHeight: 44) }
      Button("Close", systemImage: "xmark") { self.said = nil }.labelStyle(.iconOnly).foregroundStyle(.secondary).frame(width: 44, height: 44)
    }
    .buttonStyle(.plain)
    .padding(.leading, 16).background(Color.row)
  }

  @ViewBuilder private var nothing: some View {
    if !search.isEmpty { ContentUnavailableView.search(text: search) }
    else if shelf == .stars { ContentUnavailableView("No favorites yet", systemImage: "star", description: Text("Tap the star beside a patch to keep it here.")) }
    else { ContentUnavailableView("Nothing saved yet", systemImage: "square.and.arrow.down", description: Text("Change a sound to your liking, then tap Save.")) }
  }

  // MARK: What the buttons do

  /// Says what went wrong, or what `act` returns.
  private func attempt(_ act: () throws(Library.Problem) -> Said) {
    do { said = try act() } catch { said = Said(words: error.words) }
  }
  private func putBack(_ patch: Patch) {
    attempt { () throws(Library.Problem) in
      let back = try library.putBack(patch)
      return Said(words: "“\(back.name)” is back.")
    }
  }

  private func save() {
    attempt { () throws(Library.Problem) in
      let (saved, replaced) = try library.save(synth.sound, as: typed)
      synth.saved(as: saved)
      return Said(words: "\(replaced == nil ? "Saved" : "Replaced") “\(saved.name)”.", undo: replaced.map { old in { putBack(old) } })
    }
  }
  private func rename(_ patch: Patch) {
    attempt { () throws(Library.Problem) in
      let now = try library.rename(patch, to: typed)
      if synth.patch.id == patch.id { synth.saved(as: Patch(id: now.id, name: now.name, about: now.about, fields: synth.patch.fields)) }
      return Said(words: "It is called “\(now.name)” now.")
    }
  }
  private func delete(_ patch: Patch) {
    attempt { () throws(Library.Problem) in
      try library.delete(patch)
      return Said(words: "Deleted “\(patch.name)”.") { putBack(patch) }
    }
  }
  private func openLink() {
    do throws(PatchFile.Problem) { said = Said(words: synth.open(try PatchFile(link: typed), keepingIn: library)) }
    catch { said = Said(words: error.words) }
  }
}
