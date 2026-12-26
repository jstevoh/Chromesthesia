// What the plug-in asks of the machine it is on: pictures read and written, and a window with menus. mac/platform.mm
// does it with Apple's own frameworks; test/platform.cpp draws into memory, for the checks. A Windows one is all that a
// Windows plug-in would add.
#pragma once
#include <cstdint>
#include <functional>
#include <memory>
#include <optional>
#include <string>
#include <string_view>
#include <vector>

namespace chroma::desktop {

struct Image {
  int width = 0, height = 0;
  std::vector<uint8_t> rgba; // rows from the top

  /// The middle of it that fills a view of this shape (width over height), at another size.
  Image filling(double shape, int w, int h) const;
};

/// Any picture file the machine can read, upright and no longer than `longest` on a side.
std::optional<Image> readPicture(std::string_view file, int longest);
/// Empty when it can't.
std::string writeJpeg(const Image &image);

struct Colour { double r, g, b, a = 1; };
struct Box {
  double x = 0, y = 0, w = 0, h = 0;
  bool holds(double px, double py) const { return px >= x && px < x + w && py >= y && py < y + h; }
};
enum class Align { left, middle, right };

/// Drawing, in points from the top left.
class Canvas {
public:
  virtual ~Canvas() = default;
  virtual void box(const Box &at, double corner, Colour colour) = 0;
  virtual void ring(double x, double y, double r, double line, Colour colour) = 0;
  virtual void disc(double x, double y, double r, Colour colour) = 0;
  /// White that fades to nothing at `r`.
  virtual void glow(double x, double y, double r, double strength) = 0;
  virtual void line(double x1, double y1, double x2, double y2, double width, Colour colour) = 0;
  /// One line, in the middle of the box's height, cut with "…" when it is too long.
  virtual void text(std::string_view words, const Box &at, Align align, double size, bool isBold, Colour colour) = 0;
  virtual double width(std::string_view words, double size, bool isBold) = 0;
  /// The whole picture into the box. `image` stays the same object while it shows.
  virtual void picture(const std::shared_ptr<const Image> &image, const Box &at, double corner) = 0;
  /// Only inside this box, until `unclip`.
  virtual void clip(const Box &at) = 0;
  virtual void unclip() = 0;
};

struct MenuItem {
  std::string words;
  std::function<void()> chosen; // nothing for a heading
  bool isOn = false;
  std::vector<MenuItem> inside = {};
};

/// A part of the window that can be used, for the mouse and for VoiceOver.
struct Item {
  enum class Kind { button, menu, toggle, slider, tab, stage };
  Kind kind;
  Box at;
  std::string name, value;
  std::function<void()> press = nullptr;     // all but sliders
  std::function<void(int)> step = nullptr;   // sliders: a twentieth up or down
  uint32_t address = 0;                      // of its control, if it has one
  bool isOn = false;
  std::optional<Colour> swatch = {};         // of the picture's color it stands for
};

/// The machine's side of an open window.
class Shell {
public:
  virtual ~Shell() = default;
  virtual void menu(std::vector<MenuItem> items, const Box &at) = 0;
  /// `chosen` gets the file's bytes and its name without the ending.
  virtual void openPicture(std::function<void(std::string bytes, std::string name)> chosen) = 0;
  virtual void redraw() = 0;
};

class Window;
/// The window in the machine's own terms, inside `parent`, which a host gave (an NSView on a Mac).
class View {
public:
  virtual ~View() = default;
  virtual bool attach(void *parent) = 0;
  virtual void size(double w, double h) = 0;
  virtual void show(bool isShown) = 0;
};
/// nullptr where there are no windows. `window` lives longer than the view.
std::unique_ptr<View> makeView(Window &window);

} // namespace chroma::desktop
