// The Mac's side of the plug-in (src/platform.hpp): pictures by ImageIO, and the window as an NSView.
//
// Compiled into each plug-in with a CHROMA_VIEW of its own: a host may open the VST3 and the Audio Unit together, and
// Objective-C knows classes by name alone.
#include "window.hpp"
#import <AppKit/AppKit.h>
#import <ImageIO/ImageIO.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>
#include <algorithm>
#include <cmath>

#define JOINED(a, b) a##b
#define JOIN(a, b) JOINED(a, b)
#define CHROMA_PART JOIN(CHROMA_VIEW, Part)

using namespace chroma::desktop;

// ---------- Pictures ----------

namespace {
struct Release { void operator()(CFTypeRef one) const { if (one) CFRelease(one); } };
template <typename T> using Held = std::unique_ptr<std::remove_pointer_t<T>, Release>;

Held<CGContextRef> bitmap(int w, int h, void *data) {
  const Held<CGColorSpaceRef> space(CGColorSpaceCreateWithName(kCGColorSpaceSRGB));
  return Held<CGContextRef>(CGBitmapContextCreate(data, static_cast<size_t>(w), static_cast<size_t>(h), 8, static_cast<size_t>(w) * 4, space.get(), static_cast<uint32_t>(kCGImageAlphaPremultipliedLast)));
}
Held<CGImageRef> imageOf(const Image &image) {
  const auto context = bitmap(image.width, image.height, const_cast<uint8_t *>(image.rgba.data()));
  return Held<CGImageRef>(context ? CGBitmapContextCreateImage(context.get()) : nullptr);
}
} // namespace

namespace chroma::desktop {

std::optional<Image> readPicture(std::string_view file, int longest) {
  const Held<CFDataRef> data(CFDataCreate(nullptr, reinterpret_cast<const UInt8 *>(file.data()), static_cast<CFIndex>(file.size())));
  const Held<CGImageSourceRef> source(data ? CGImageSourceCreateWithData(data.get(), nullptr) : nullptr);
  if (!source) return {};
  NSDictionary *how = @{(id)kCGImageSourceCreateThumbnailFromImageAlways: @YES, (id)kCGImageSourceCreateThumbnailWithTransform: @YES, (id)kCGImageSourceThumbnailMaxPixelSize: @(longest)};
  const Held<CGImageRef> read(CGImageSourceCreateThumbnailAtIndex(source.get(), 0, (__bridge CFDictionaryRef)how));
  if (!read) return {};
  Image image{static_cast<int>(CGImageGetWidth(read.get())), static_cast<int>(CGImageGetHeight(read.get())), {}};
  image.rgba.resize(static_cast<size_t>(image.width) * static_cast<size_t>(image.height) * 4);
  const auto context = bitmap(image.width, image.height, image.rgba.data());
  if (!context) return {};
  CGContextDrawImage(context.get(), CGRectMake(0, 0, image.width, image.height), read.get());
  return image;
}

std::string writeJpeg(const Image &image) {
  const auto made = imageOf(image);
  NSMutableData *data = [NSMutableData data];
  const Held<CGImageDestinationRef> to(CGImageDestinationCreateWithData((__bridge CFMutableDataRef)data, (__bridge CFStringRef)UTTypeJPEG.identifier, 1, nullptr));
  if (!made || !to) return {};
  CGImageDestinationAddImage(to.get(), made.get(), (__bridge CFDictionaryRef) @{(id)kCGImageDestinationLossyCompressionQuality: @0.88});
  if (!CGImageDestinationFinalize(to.get())) return {};
  return std::string(static_cast<const char *>(data.bytes), data.length);
}

} // namespace chroma::desktop

// ---------- Drawing ----------

namespace {

NSString *text(std::string_view words) {
  NSString *made = [[NSString alloc] initWithBytes:words.data() length:words.size() encoding:NSUTF8StringEncoding];
  return made ? made : @"";
}
NSRect rect(const Box &b) { return NSMakeRect(b.x, b.y, b.w, b.h); }

/// Into the view that is being drawn. It is flipped, so that y runs down.
class Drawing : public Canvas {
public:
  /// The picture at the size it shows in, kept from one drawing to the next: resizing it takes longer than all the rest.
  struct Kept { std::shared_ptr<const Image> of; double w = 0, h = 0, scale = 0; Held<CGImageRef> image; };
  Drawing(CGContextRef context, double scale, Kept &kept) : c(context), scale(scale), kept(kept) {}

  void box(const Box &b, double corner, Colour k) override { fill(k); path(b, corner); CGContextFillPath(c); }
  void ring(double x, double y, double r, double line, Colour k) override {
    CGContextSetRGBStrokeColor(c, k.r, k.g, k.b, k.a);
    CGContextSetLineWidth(c, line);
    CGContextStrokeEllipseInRect(c, CGRectMake(x - r, y - r, 2 * r, 2 * r));
  }
  void disc(double x, double y, double r, Colour k) override { fill(k); CGContextFillEllipseInRect(c, CGRectMake(x - r, y - r, 2 * r, 2 * r)); }
  void glow(double x, double y, double r, double strength) override {
    const Held<CGColorSpaceRef> space(CGColorSpaceCreateWithName(kCGColorSpaceSRGB));
    const CGFloat colours[] = {1, 1, 1, strength, 1, 1, 1, 0}, places[] = {0, 1};
    const Held<CGGradientRef> fade(CGGradientCreateWithColorComponents(space.get(), colours, places, 2));
    CGContextDrawRadialGradient(c, fade.get(), CGPointMake(x, y), 3, CGPointMake(x, y), r, kCGGradientDrawsBeforeStartLocation);
  }
  void line(double x1, double y1, double x2, double y2, double width, Colour k) override {
    CGContextSetRGBStrokeColor(c, k.r, k.g, k.b, k.a);
    CGContextSetLineWidth(c, width);
    CGContextSetLineCap(c, kCGLineCapRound);
    CGContextMoveToPoint(c, x1, y1);
    CGContextAddLineToPoint(c, x2, y2);
    CGContextStrokePath(c);
  }
  void text(std::string_view words, const Box &b, Align align, double size, bool isBold, Colour k) override {
    NSMutableParagraphStyle *style = [[NSMutableParagraphStyle alloc] init];
    style.alignment = align == Align::left ? NSTextAlignmentLeft : align == Align::right ? NSTextAlignmentRight : NSTextAlignmentCenter;
    style.lineBreakMode = NSLineBreakByTruncatingTail;
    NSFont *font = fontOf(size, isBold);
    const double high = std::ceil(font.ascender - font.descender);
    [::text(words) drawInRect:NSMakeRect(b.x, b.y + (b.h - high) / 2, b.w, high)
               withAttributes:@{NSFontAttributeName: font, NSParagraphStyleAttributeName: style, NSForegroundColorAttributeName: [NSColor colorWithSRGBRed:k.r green:k.g blue:k.b alpha:k.a]}];
  }
  double width(std::string_view words, double size, bool isBold) override { return std::ceil([::text(words) sizeWithAttributes:@{NSFontAttributeName: fontOf(size, isBold)}].width); }
  void picture(const std::shared_ptr<const Image> &image, const Box &b, double corner) override {
    if (kept.of != image || kept.w != b.w || kept.h != b.h || kept.scale != scale) {
      const int w = std::max(1, static_cast<int>(std::lround(b.w * scale))), h = std::max(1, static_cast<int>(std::lround(b.h * scale)));
      const auto context = bitmap(w, h, nullptr);
      const auto whole = imageOf(*image);
      if (!context || !whole) return;
      CGContextSetInterpolationQuality(context.get(), kCGInterpolationHigh);
      CGContextDrawImage(context.get(), CGRectMake(0, 0, w, h), whole.get());
      kept.of = image;
      kept.w = b.w;
      kept.h = b.h;
      kept.scale = scale;
      kept.image.reset(CGBitmapContextCreateImage(context.get()));
    }
    CGContextSaveGState(c);
    path(b, corner);
    CGContextClip(c);
    CGContextTranslateCTM(c, b.x, b.y + b.h); // a CGImage stands on its head in a flipped view
    CGContextScaleCTM(c, 1, -1);
    CGContextDrawImage(c, CGRectMake(0, 0, b.w, b.h), kept.image.get());
    CGContextRestoreGState(c);
  }
  void clip(const Box &b) override { CGContextSaveGState(c); CGContextClipToRect(c, rect(b)); }
  void unclip() override { CGContextRestoreGState(c); }

private:
  CGContextRef c;
  double scale;
  Kept &kept;
  void fill(Colour k) { CGContextSetRGBFillColor(c, k.r, k.g, k.b, k.a); }
  void path(const Box &b, double corner) {
    const double r = std::min({corner, b.w / 2, b.h / 2});
    const Held<CGPathRef> made(CGPathCreateWithRoundedRect(rect(b), r, r, nullptr));
    CGContextBeginPath(c);
    CGContextAddPath(c, made.get());
  }
  static NSFont *fontOf(double size, bool isBold) { return [NSFont systemFontOfSize:size weight:isBold ? NSFontWeightSemibold : NSFontWeightRegular]; }
};

} // namespace

// ---------- The view ----------

/// One thing in the window, for VoiceOver.
@interface CHROMA_PART : NSAccessibilityElement
@property(copy) void (^press)(void);
@property(copy) void (^step)(int);
@end
@implementation CHROMA_PART
- (BOOL)accessibilityPerformPress { if (!self.press) return NO; self.press(); return YES; }
- (BOOL)accessibilityPerformShowMenu { return [self accessibilityPerformPress]; }
- (BOOL)accessibilityPerformIncrement { if (!self.step) return NO; self.step(1); return YES; }
- (BOOL)accessibilityPerformDecrement { if (!self.step) return NO; self.step(-1); return YES; }
@end

@interface CHROMA_VIEW : NSView {
@public
  Window *window; // nullptr once the host has closed it
}
- (void)stop;
- (void)showMenu:(std::vector<MenuItem>)items at:(Box)at;
- (void)choosePicture:(std::function<void(std::string, std::string)>)chosen;
@end

@implementation CHROMA_VIEW {
  NSTimer *timer;
  Drawing::Kept kept;
  std::vector<std::function<void()>> choices;
}

- (instancetype)initWithWindow:(Window *)shown {
  if (!(self = [super initWithFrame:NSMakeRect(0, 0, shown->width(), shown->height())])) return nil;
  window = shown;
  self.wantsLayer = YES;
  [self registerForDraggedTypes:@[NSPasteboardTypeFileURL]];
  __weak CHROMA_VIEW *weak = self;
  timer = [NSTimer timerWithTimeInterval:1.0 / 30 repeats:YES block:^(NSTimer *) {
    CHROMA_VIEW *view = weak;
    if (view && view->window && view.window && !view.isHiddenOrHasHiddenAncestor && view->window->isNew()) view.needsDisplay = YES;
  }];
  [NSRunLoop.mainRunLoop addTimer:timer forMode:NSRunLoopCommonModes]; // also while a menu is open
  return self;
}
- (void)stop {
  [timer invalidate];
  window = nullptr;
  choices.clear();
}

- (BOOL)isFlipped { return YES; }
- (BOOL)isOpaque { return YES; }
- (BOOL)acceptsFirstMouse:(NSEvent *)event { return YES; }
- (BOOL)mouseDownCanMoveWindow { return NO; }
// It never takes the keyboard: the host plays notes with it, and its space bar starts the song.
- (BOOL)acceptsFirstResponder { return NO; }

- (void)drawRect:(NSRect)dirty {
  if (!window) return;
  Drawing canvas(NSGraphicsContext.currentContext.CGContext, self.window ? self.window.backingScaleFactor : 2, kept);
  window->draw(canvas);
}
- (void)viewDidChangeBackingProperties { [super viewDidChangeBackingProperties]; self.needsDisplay = YES; }

- (NSPoint)placeOf:(NSEvent *)event { return [self convertPoint:event.locationInWindow fromView:nil]; }
- (void)mouseDown:(NSEvent *)event {
  const NSPoint at = [self placeOf:event];
  if (window) window->press(at.x, at.y, static_cast<int>(event.clickCount));
  self.needsDisplay = YES;
}
- (void)mouseDragged:(NSEvent *)event {
  const NSPoint at = [self placeOf:event];
  if (window) window->drag(at.x, at.y, (event.modifierFlags & NSEventModifierFlagShift) != 0);
  self.needsDisplay = YES;
}
- (void)mouseUp:(NSEvent *)event { if (window) window->release(); }
- (void)scrollWheel:(NSEvent *)event {
  const NSPoint at = [self placeOf:event];
  if (window) window->wheel(at.x, at.y, event.scrollingDeltaY * (event.hasPreciseScrollingDeltas ? 1 : 12));
  self.needsDisplay = YES;
}
- (void)magnifyWithEvent:(NSEvent *)event {
  const NSPoint at = [self placeOf:event];
  if (window) window->pinch(at.x, at.y, 1 + event.magnification);
  self.needsDisplay = YES;
}

// ---------- Menus ----------

- (NSMenu *)menuOf:(const std::vector<MenuItem> &)items {
  NSMenu *menu = [[NSMenu alloc] init];
  menu.autoenablesItems = NO;
  for (const MenuItem &one : items) {
    const bool isHeading = !one.chosen && one.inside.empty();
    if (isHeading && menu.numberOfItems) [menu addItem:NSMenuItem.separatorItem];
    NSMenuItem *item = [[NSMenuItem alloc] initWithTitle:text(one.words) action:one.chosen ? @selector(choose:) : nil keyEquivalent:@""];
    item.enabled = !isHeading;
    item.state = one.isOn ? NSControlStateValueOn : NSControlStateValueOff;
    if (one.chosen) { item.target = self; item.tag = static_cast<NSInteger>(choices.size()); choices.push_back(one.chosen); }
    if (!one.inside.empty()) item.submenu = [self menuOf:one.inside];
    [menu addItem:item];
  }
  return menu;
}
- (void)choose:(NSMenuItem *)item {
  const auto nth = static_cast<size_t>(item.tag);
  if (!window || nth >= choices.size()) return;
  const auto act = choices[nth];
  act();
  self.needsDisplay = YES;
}
- (void)showMenu:(std::vector<MenuItem>)items at:(Box)at {
  choices.clear();
  NSMenu *menu = [self menuOf:items];
  const NSPoint place = NSMakePoint(at.x, at.y + at.h);
  // After the click that asked for it: a menu keeps the thread until it is closed.
  dispatch_async(dispatch_get_main_queue(), ^{ if (self->window && self.window) [menu popUpMenuPositioningItem:nil atLocation:place inView:self]; });
}

// ---------- A person's picture ----------

- (void)choosePicture:(std::function<void(std::string, std::string)>)chosen {
  NSOpenPanel *panel = [NSOpenPanel openPanel];
  panel.allowedContentTypes = @[UTTypeImage];
  __weak CHROMA_VIEW *weak = self;
  [panel beginWithCompletionHandler:^(NSModalResponse answer) {
    CHROMA_VIEW *view = weak;
    if (answer != NSModalResponseOK || !view || !view->window) return;
    [view give:panel.URL to:chosen];
  }];
}
- (void)give:(NSURL *)url to:(const std::function<void(std::string, std::string)> &)chosen {
  NSData *data = [NSData dataWithContentsOfURL:url options:NSDataReadingMappedIfSafe error:nil];
  chosen(std::string(static_cast<const char *>(data.bytes), data.length), url.URLByDeletingPathExtension.lastPathComponent.UTF8String ?: "");
  self.needsDisplay = YES;
}
- (NSURL *)pictureIn:(id<NSDraggingInfo>)drag {
  return [drag.draggingPasteboard readObjectsForClasses:@[NSURL.class] options:@{NSPasteboardURLReadingFileURLsOnlyKey: @YES, NSPasteboardURLReadingContentsConformToTypesKey: @[UTTypeImage.identifier]}].firstObject;
}
- (NSDragOperation)draggingEntered:(id<NSDraggingInfo>)drag { return [self pictureIn:drag] ? NSDragOperationCopy : NSDragOperationNone; }
- (BOOL)performDragOperation:(id<NSDraggingInfo>)drag {
  NSURL *url = [self pictureIn:drag];
  if (!url || !window) return NO;
  Window *to = window;
  [self give:url to:[to](std::string bytes, std::string name) { to->open(bytes, name); }];
  return YES;
}

// ---------- VoiceOver ----------

- (BOOL)isAccessibilityElement { return NO; }
- (NSArray *)accessibilityChildren {
  NSMutableArray *all = [NSMutableArray array];
  if (!window) return all;
  __weak CHROMA_VIEW *weak = self;
  for (const Item &item : window->items()) {
    CHROMA_PART *part = [[CHROMA_PART alloc] init];
    part.accessibilityParent = self;
    part.accessibilityLabel = text(item.name);
    part.accessibilityFrame = [self.window convertRectToScreen:[self convertRect:rect(item.at) toView:nil]];
    switch (item.kind) {
      case Item::Kind::button: part.accessibilityRole = NSAccessibilityButtonRole; break;
      case Item::Kind::menu: part.accessibilityRole = NSAccessibilityPopUpButtonRole; break;
      case Item::Kind::toggle: part.accessibilityRole = NSAccessibilityCheckBoxRole; break;
      case Item::Kind::tab: part.accessibilityRole = NSAccessibilityRadioButtonRole; break;
      case Item::Kind::slider: part.accessibilityRole = NSAccessibilitySliderRole; break;
      case Item::Kind::stage: part.accessibilityRole = NSAccessibilityImageRole; break;
    }
    if (item.kind == Item::Kind::toggle || item.kind == Item::Kind::tab) part.accessibilityValue = @(item.isOn);
    else if (!item.value.empty()) part.accessibilityValue = text(item.value);
    if (const auto press = item.press) part.press = ^{ CHROMA_VIEW *view = weak; if (view && view->window) { press(); view.needsDisplay = YES; } };
    if (const auto step = item.step) part.step = ^(int by) { CHROMA_VIEW *view = weak; if (view && view->window) { step(by); view.needsDisplay = YES; } };
    [all addObject:part];
  }
  return all;
}
@end

// ---------- For the plug-in ----------

namespace {

class MacView : public View, public Shell {
public:
  explicit MacView(Window &window) : window(window), view([[CHROMA_VIEW alloc] initWithWindow:&window]) { window.shell = this; }
  ~MacView() override {
    window.release();
    window.shell = nullptr;
    [view stop];
    [view removeFromSuperview];
  }
  bool attach(void *parent) override {
    if (!parent) return false;
    [(__bridge NSView *)parent addSubview:view];
    return true;
  }
  void size(double w, double h) override { [view setFrame:NSMakeRect(0, 0, w, h)]; view.needsDisplay = YES; }
  void show(bool isShown) override { view.hidden = !isShown; }

  void menu(std::vector<MenuItem> items, const Box &at) override { [view showMenu:std::move(items) at:at]; }
  void openPicture(std::function<void(std::string, std::string)> chosen) override { [view choosePicture:std::move(chosen)]; }
  void redraw() override { view.needsDisplay = YES; }

private:
  Window &window;
  CHROMA_VIEW *view;
};

} // namespace

std::unique_ptr<View> chroma::desktop::makeView(Window &window) { return std::make_unique<MacView>(window); }
