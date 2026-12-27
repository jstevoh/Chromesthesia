// The window drawn into files, without a screen: chroma-desktop-pictures <folder>. A Mac draws the same with its own
// letters (mac/platform.mm).
#include "window.hpp"
#include <cairo.h>
#include <algorithm>
#include <cmath>
#include <iostream>

using namespace chroma::desktop;

class Drawn : public Canvas {
public:
  Drawn(double w, double h, double scale) : surface(cairo_image_surface_create(CAIRO_FORMAT_ARGB32, static_cast<int>(w * scale), static_cast<int>(h * scale))), c(cairo_create(surface)) { cairo_scale(c, scale, scale); }
  ~Drawn() override { cairo_destroy(c); cairo_surface_destroy(surface); }
  bool save(const std::string &file) { return cairo_surface_write_to_png(surface, file.c_str()) == CAIRO_STATUS_SUCCESS; }

  void box(const Box &b, double r, Colour k) override { shape(b, r); paint(k); cairo_fill(c); }
  void ring(double x, double y, double r, double line, Colour k) override { cairo_new_path(c); cairo_arc(c, x, y, r, 0, 2 * M_PI); cairo_set_line_width(c, line); paint(k); cairo_stroke(c); }
  void disc(double x, double y, double r, Colour k) override { cairo_new_path(c); cairo_arc(c, x, y, r, 0, 2 * M_PI); paint(k); cairo_fill(c); }
  void glow(double x, double y, double r, double strength) override {
    cairo_pattern_t *fade = cairo_pattern_create_radial(x, y, 3, x, y, r);
    cairo_pattern_add_color_stop_rgba(fade, 0, 1, 1, 1, strength);
    cairo_pattern_add_color_stop_rgba(fade, 1, 1, 1, 1, 0);
    cairo_set_source(c, fade);
    cairo_new_path(c);
    cairo_arc(c, x, y, r, 0, 2 * M_PI);
    cairo_fill(c);
    cairo_pattern_destroy(fade);
  }
  void line(double x1, double y1, double x2, double y2, double width, Colour k) override {
    cairo_new_path(c);
    cairo_move_to(c, x1, y1);
    cairo_line_to(c, x2, y2);
    cairo_set_line_cap(c, CAIRO_LINE_CAP_ROUND);
    cairo_set_line_width(c, width);
    paint(k);
    cairo_stroke(c);
  }
  void text(std::string_view words, const Box &b, Align align, double size, bool isBold, Colour k) override {
    std::string shown(words);
    if (width(shown, size, isBold) > b.w) {
      while (!shown.empty() && width(shown + "…", size, isBold) > b.w) { do shown.pop_back(); while (!shown.empty() && (static_cast<unsigned char>(shown.back()) & 0xc0) == 0xc0); }
      shown += "…";
      std::cout << "cut: " << words << "\n";
    }
    const double wide = width(shown, size, isBold);
    cairo_font_extents_t font;
    cairo_font_extents(c, &font);
    cairo_move_to(c, align == Align::left ? b.x : align == Align::right ? b.x + b.w - wide : b.x + (b.w - wide) / 2, b.y + (b.h + font.ascent - font.descent) / 2);
    paint(k);
    cairo_show_text(c, shown.c_str());
  }
  double width(std::string_view words, double size, bool isBold) override {
    cairo_select_font_face(c, "Inter", CAIRO_FONT_SLANT_NORMAL, isBold ? CAIRO_FONT_WEIGHT_BOLD : CAIRO_FONT_WEIGHT_NORMAL);
    cairo_set_font_size(c, size);
    cairo_text_extents_t extents;
    cairo_text_extents(c, std::string(words).c_str(), &extents);
    return extents.x_advance;
  }
  void picture(const std::shared_ptr<const Image> &image, const Box &b, double r) override {
    cairo_surface_t *from = cairo_image_surface_create(CAIRO_FORMAT_RGB24, image->width, image->height);
    unsigned char *to = cairo_image_surface_get_data(from);
    for (int y = 0; y < image->height; y++) for (int x = 0; x < image->width; x++) {
      const uint8_t *p = &image->rgba[static_cast<size_t>(y * image->width + x) * 4];
      reinterpret_cast<uint32_t *>(to + y * cairo_image_surface_get_stride(from))[x] = static_cast<uint32_t>(p[0] << 16 | p[1] << 8 | p[2]);
    }
    cairo_surface_mark_dirty(from);
    cairo_save(c);
    shape(b, r);
    cairo_clip(c);
    cairo_translate(c, b.x, b.y);
    cairo_scale(c, b.w / image->width, b.h / image->height);
    cairo_set_source_surface(c, from, 0, 0);
    cairo_paint(c);
    cairo_restore(c);
    cairo_surface_destroy(from);
  }
  void clip(const Box &b) override { cairo_save(c); cairo_new_path(c); cairo_rectangle(c, b.x, b.y, b.w, b.h); cairo_clip(c); }
  void unclip() override { cairo_restore(c); }

private:
  cairo_surface_t *surface;
  cairo_t *c;
  void paint(Colour k) { cairo_set_source_rgba(c, k.r, k.g, k.b, k.a); }
  void shape(const Box &b, double r) {
    r = std::min({r, b.w / 2, b.h / 2});
    cairo_new_path(c);
    cairo_arc(c, b.x + b.w - r, b.y + r, r, -M_PI / 2, 0);
    cairo_arc(c, b.x + b.w - r, b.y + b.h - r, r, 0, M_PI / 2);
    cairo_arc(c, b.x + r, b.y + b.h - r, r, M_PI / 2, M_PI);
    cairo_arc(c, b.x + r, b.y + r, r, M_PI, 3 * M_PI / 2);
    cairo_close_path(c);
  }
};

int main(int count, char **words) {
  if (count < 2) return 2;
  const std::string folder = std::string(words[1]) + "/";
  const Library library{std::filesystem::path(RESOURCES)};
  Instrument it(library);
  Window window(it);
  int fails = 0;
  const auto shot = [&](const std::string &name) { Drawn canvas(window.width(), window.height(), 2); window.draw(canvas); fails += !canvas.save(folder + name + ".png"); };
  const auto click = [&](const std::string &name) { for (const Item &i : window.items()) if (i.name == name) { window.press(i.at.x + 5, i.at.y + 5, 1); window.release(); return; } fails++; std::cerr << "no " << name << "\n"; };
  shot("1-opened");
  it.prepare(48000);
  chroma_midi(it.engine(), 0x90, 60, 100);
  float left[512], right[512];
  for (int k = 0; k < 200; k++) it.render(left, right, 512);
  shot("2-a-key-held");
  for (const char *page : {"Pitch", "Voices", "Scan", "Picture", "Rack", "Effects", "Output", "Drone", "Sequencer"}) { click(page); shot(std::string("page-") + page); }
  click("Sound");
  for (const auto &[name, file] : {std::pair{"Ridge Walker", "mode-landscape"}, {"Night Score", "mode-score"}, {"Stained Glass Band", "mode-color"}}) {
    it.load(*library.patch(name));
    for (int k = 0; k < 300; k++) it.render(left, right, 512);
    shot(file);
  }
  it.load(library.patches.front());
  for (int k = 0; k < 200; k++) it.render(left, right, 512);
  window.size(Window::LEAST_W, Window::LEAST_H);
  shot("3-smallest");
  window.size(1600, 900);
  shot("4-large");
  return fails ? 1 : 0;
}
