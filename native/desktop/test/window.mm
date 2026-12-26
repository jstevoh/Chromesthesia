// The plug-in's windows on a real Mac, by the way hosts open them:
//   chroma-window-test <the .vst3 or "au"> <folder for pictures>
#include "pluginterfaces/base/funknownimpl.h"
#include "pluginterfaces/gui/iplugview.h"
#include "pluginterfaces/vst/ivstaudioprocessor.h"
#include "public.sdk/source/vst/hosting/hostclasses.h"
#include "public.sdk/source/vst/hosting/module.h"
#include "public.sdk/source/vst/hosting/plugprovider.h"
#import <AppKit/AppKit.h>
#import <AudioToolbox/AudioToolbox.h>
#import <AudioUnit/AUCocoaUIView.h>
#include <cmath>
#include <cstdio>
#include <string>

using namespace Steinberg;

static int fails = 0;
static void need(bool isRight, const char *what) { if (!isRight) { fails++; std::fprintf(stderr, "FAIL  %s\n", what); } }
static void wait(double seconds) { [NSRunLoop.mainRunLoop runUntilDate:[NSDate dateWithTimeIntervalSinceNow:seconds]]; }

static NSBitmapImageRep *look(NSView *view) {
  NSBitmapImageRep *picture = [view bitmapImageRepForCachingDisplayInRect:view.bounds];
  [view cacheDisplayInRect:view.bounds toBitmapImageRep:picture];
  return picture;
}
static void keep(NSView *view, NSString *file) { [[look(view) representationUsingType:NSBitmapImageFileTypePNG properties:@{}] writeToFile:file atomically:YES]; }
/// How many of the picture's pixels, looked at in steps, are another colour.
static double apart(NSBitmapImageRep *a, NSBitmapImageRep *b) {
  int all = 0, other = 0;
  for (NSInteger y = 0; y < a.pixelsHigh; y += 7) for (NSInteger x = 0; x < a.pixelsWide; x += 7, all++) {
    NSColor *p = [a colorAtX:x y:y], *q = [b colorAtX:x y:y];
    other += std::fabs(p.redComponent - q.redComponent) + std::fabs(p.greenComponent - q.greenComponent) + std::fabs(p.blueComponent - q.blueComponent) > 0.1;
  }
  return all ? static_cast<double>(other) / all : 0;
}
static NSView *ours(NSView *in) {
  if ([NSStringFromClass(in.class) hasPrefix:@"ChromaDesktopView_"]) return in;
  for (NSView *one in in.subviews) if (NSView *found = ours(one)) return found;
  return nil;
}
/// `x` and `y` from the top left of the plug-in.
static void mouse(NSView *view, NSEventType type, double x, double y) {
  const NSPoint at = [view convertPoint:NSMakePoint(x, y) toView:nil];
  NSEvent *event = [NSEvent mouseEventWithType:type location:at modifierFlags:0 timestamp:NSProcessInfo.processInfo.systemUptime windowNumber:view.window.windowNumber context:nil eventNumber:0 clickCount:1 pressure:1];
  if (type == NSEventTypeLeftMouseDown) [view mouseDown:event];
  else if (type == NSEventTypeLeftMouseDragged) [view mouseDragged:event];
  else [view mouseUp:event];
}

static void use(NSView *host, NSString *folder, NSString *name) {
  wait(0.4);
  NSView *view = ours(host);
  need(view != nil, "there is no window of ours in the host's");
  if (!view) return;
  need(view.bounds.size.width >= 820 && view.bounds.size.height >= 400, "the window has no size");
  NSBitmapImageRep *first = look(view);
  keep(view, [NSString stringWithFormat:@"%@/%@-1-opened.png", folder, name]);
  NSArray *parts = view.accessibilityChildren;
  need(parts.count > 15, "VoiceOver finds nothing in the window");
  id effects = nil;
  for (id part in parts) if ([[part accessibilityLabel] isEqual:@"Effects"]) effects = part;
  need([effects accessibilityPerformPress], "VoiceOver can't press a tab");
  wait(0.2);
  need(apart(first, look(view)) > 0.01, "the window looks the same with another page");
  keep(view, [NSString stringWithFormat:@"%@/%@-2-effects.png", folder, name]);
  // The second row is a slider: drawn to its end.
  NSBitmapImageRep *before = look(view);
  const double right = view.bounds.size.width - 40, y = 12 + 84 + 12 + 4 + 38 + 34;
  mouse(view, NSEventTypeLeftMouseDown, right - 250, y);
  mouse(view, NSEventTypeLeftMouseDragged, right, y);
  mouse(view, NSEventTypeLeftMouseUp, right, y);
  wait(0.2);
  need(apart(before, look(view)) > 0.0005, "a slider that is dragged stays where it was");
  keep(view, [NSString stringWithFormat:@"%@/%@-3-dragged.png", folder, name]);
  std::printf("ok    %s: opened, %lu things for VoiceOver, a tab pressed and a slider dragged\n", name.UTF8String, static_cast<unsigned long>(parts.count));
}

int main(int count, char **args) {
  @autoreleasepool {
    if (count < 3) return 2;
    [NSApplication sharedApplication];
    NSApp.activationPolicy = NSApplicationActivationPolicyAccessory;
    NSString *folder = @(args[2]);
    NSWindow *window = [[NSWindow alloc] initWithContentRect:NSMakeRect(60, 60, 1000, 500) styleMask:NSWindowStyleMaskTitled backing:NSBackingStoreBuffered defer:NO];
    window.releasedWhenClosed = NO;
    [window orderFrontRegardless];

    if (std::string(args[1]) == "au") {
      const AudioComponentDescription which = {kAudioUnitType_MusicDevice, 'ChrD', 'OmBr', 0, 0};
      AudioComponent found = AudioComponentFindNext(nullptr, &which);
      AudioUnit unit = nullptr;
      need(found && AudioComponentInstanceNew(found, &unit) == noErr, "the system has no such Audio Unit");
      if (!unit) return 1;
      AudioUnitCocoaViewInfo info{};
      UInt32 size = sizeof info;
      need(AudioUnitGetProperty(unit, kAudioUnitProperty_CocoaUI, kAudioUnitScope_Global, 0, &info, &size) == noErr, "the Audio Unit has no window");
      NSBundle *bundle = [NSBundle bundleWithURL:(__bridge NSURL *)info.mCocoaAUViewBundleLocation];
      [bundle load];
      id<AUCocoaUIBase> maker = [[NSClassFromString((__bridge NSString *)info.mCocoaAUViewClass[0]) alloc] init];
      NSView *view = [maker uiViewForAudioUnit:unit withSize:NSMakeSize(1000, 500)];
      need(view != nil, "the Audio Unit makes no window");
      [window.contentView addSubview:view];
      use(window.contentView, folder, @"au");
      [view removeFromSuperview];
      view = nil;
      wait(0.3);
      AudioComponentInstanceDispose(unit);
    } else {
      std::string why;
      auto module = VST3::Hosting::Module::create(args[1], why);
      need(module != nullptr, why.c_str());
      if (!module) return 1;
      auto host = owned(new Vst::HostApplication());
      Vst::PluginContextFactory::instance().setPluginContext(host);
      for (const auto &one : module->getFactory().classInfos()) {
        if (one.category() != kVstAudioEffectClass) continue;
        Vst::PlugProvider provider(module->getFactory(), one, true);
        need(provider.initialize(), "it does not begin");
        IPtr<IPlugView> view = owned(provider.getControllerPtr()->createView(Vst::ViewType::kEditor));
        need(view && view->isPlatformTypeSupported(kPlatformTypeNSView) == kResultTrue && view->attached((__bridge void *)window.contentView, kPlatformTypeNSView) == kResultTrue, "the VST3 opens no window");
        ViewRect at;
        need(view->getSize(&at) == kResultTrue && at.getWidth() == 1000 && at.getHeight() == 500, "the VST3's window has another size than it says");
        use(window.contentView, folder, @"vst3");
        ViewRect larger(0, 0, 1300, 700);
        need(view->checkSizeConstraint(&larger) == kResultTrue && view->onSize(&larger) == kResultTrue, "the VST3's window can't be resized");
        [window setContentSize:NSMakeSize(1300, 700)];
        wait(0.2);
        if (NSView *shown = ours(window.contentView)) keep(shown, [folder stringByAppendingString:@"/vst3-4-larger.png"]);
        view->removed();
        need(ours(window.contentView) == nil, "the window stays after it is closed");
      }
    }
    std::printf("%s\n", fails ? "The windows fail" : "The windows work");
  }
  return fails ? 1 : 0;
}
