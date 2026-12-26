// A second screen for a Mac that has none, 1920 by 1080, for as long as this runs. Only for the
// Apple workflow, which shows the picture on it (roadmap 2.70). The classes are Core Graphics'
// own and not public, so nothing like this may go into the app.
//   clang -fobjc-arc -framework Foundation -framework CoreGraphics second-screen.m -o second-screen
#import <CoreGraphics/CoreGraphics.h>
#import <Foundation/Foundation.h>

@interface CGVirtualDisplayMode : NSObject
- (instancetype)initWithWidth:(unsigned int)width height:(unsigned int)height refreshRate:(double)rate;
@end
@interface CGVirtualDisplaySettings : NSObject
@property(nonatomic) unsigned int hiDPI;
@property(retain, nonatomic) NSArray *modes;
@end
@interface CGVirtualDisplayDescriptor : NSObject
@property(retain, nonatomic) dispatch_queue_t queue;
@property(retain, nonatomic) NSString *name;
@property(nonatomic) unsigned int maxPixelsWide, maxPixelsHigh, productID, vendorID, serialNum;
@property(nonatomic) CGSize sizeInMillimeters;
@end
@interface CGVirtualDisplay : NSObject
@property(readonly, nonatomic) unsigned int displayID;
- (instancetype)initWithDescriptor:(CGVirtualDisplayDescriptor *)descriptor;
- (BOOL)applySettings:(CGVirtualDisplaySettings *)settings;
@end

int main(void) {
  @autoreleasepool {
    CGVirtualDisplayDescriptor *about = [NSClassFromString(@"CGVirtualDisplayDescriptor") new];
    about.queue = dispatch_get_main_queue();
    about.name = @"Test Projector";
    about.maxPixelsWide = 1920;
    about.maxPixelsHigh = 1080;
    about.sizeInMillimeters = CGSizeMake(1600, 900);
    about.productID = 0x2070;
    about.vendorID = 0x0c5e;
    about.serialNum = 1;
    CGVirtualDisplay *screen = [[NSClassFromString(@"CGVirtualDisplay") alloc] initWithDescriptor:about];
    CGVirtualDisplaySettings *settings = [NSClassFromString(@"CGVirtualDisplaySettings") new];
    settings.hiDPI = 0;
    settings.modes = @[[[NSClassFromString(@"CGVirtualDisplayMode") alloc] initWithWidth:1920 height:1080 refreshRate:60]];
    BOOL isThere = screen != nil && [screen applySettings:settings];
    [NSRunLoop.mainRunLoop runUntilDate:[NSDate dateWithTimeIntervalSinceNow:2]];
    uint32_t count = 0;
    CGGetOnlineDisplayList(0, NULL, &count);
    printf("second screen: %s, number %u, %u screens in all\n", isThere ? "made" : "refused", screen.displayID, count);
    fflush(stdout);
    if (!isThere || count < 2) return 1;
    [NSRunLoop.mainRunLoop runUntilDate:[NSDate dateWithTimeIntervalSinceNow:600]];
    (void)screen.displayID; // kept until here
  }
  return 0;
}
