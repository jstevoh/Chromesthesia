// The plug-in's window, on any machine: what is where, what it says and what a press does. It draws on a Canvas and asks
// a Shell for menus, so the checks can use it without a screen.
#pragma once
#include "instrument.hpp"

namespace chroma::desktop {

class Window {
public:
  static constexpr double WIDTH = 1000, HEIGHT = 500, LEAST_W = 820, LEAST_H = 400, MOST_W = 2400, MOST_H = 1500;

  explicit Window(Instrument &instrument) : instrument(instrument) {}
  Shell *shell = nullptr; // while it is open

  void size(double w, double h);
  double width() const { return w; }
  double height() const { return h; }

  void draw(Canvas &canvas);
  /// Whether something has changed since it was last drawn. Asked at the screen's pace.
  bool isNew();

  void press(double x, double y, int clicks);
  /// `isFine` is a tenth of the way, for a held Shift.
  void drag(double x, double y, bool isFine);
  void release();
  /// Up is more than 0.
  void wheel(double x, double y, double by);
  void pinch(double x, double y, double times);
  /// A picture file, chosen or dropped on the window.
  void open(const std::string &bytes, const std::string &name) { if (!instrument.showPhoto(bytes, name)) say("That picture could not be opened."); }

  /// All that can be used now, in reading order. Those scrolled out of sight are not in it.
  std::vector<Item> items() const;
  /// Tells the person something went wrong; it goes at the next press.
  void say(std::string words) { trouble = std::move(words); }

private:
  struct Row { const Control *control; std::string name; std::function<std::vector<MenuItem>()> menu; std::string value; std::optional<Colour> swatch = {}; };
  Instrument &instrument;
  double w = WIDTH, h = HEIGHT, scroll = 0;
  size_t page = 0;
  std::string trouble, last;
  bool hasSounded = false;

  enum class Grip { none, slider, stage } grip = Grip::none;
  const Control *gripped = nullptr;
  Box track;
  double at = 0, gripX = 0, gripY = 0, fromX = 0, fromY = 0; // `at` is where the slider stands, 0 to 1

  Box stage() const;
  Box panel() const;
  Box list() const;
  std::vector<Row> rows() const;
  double most() const; // how far the list can scroll
  std::vector<Item> all() const;
  std::vector<MenuItem> patchMenu(), pictureMenu(), keysMenu(), droneMenu();
  std::vector<MenuItem> choices(const Control &control);
  std::string keysWords() const;
  void openMenu(std::vector<MenuItem> items, const Box &under) { if (shell) shell->menu(std::move(items), under); }
  void drawPoints(Canvas &canvas, const Box &at);
};

/// Where a control's slider stands, 0 to 1, and back.
double placeOf(const Control &control, double value);
double valueAt(const Control &control, double place);

} // namespace chroma::desktop
