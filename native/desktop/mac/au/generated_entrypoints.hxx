// The other half of it: the function that Info.plist names, which makes the Audio Unit.
#pragma once
#include "detail/auv2/auv2_base_classes.h"

struct ChromaDesktop : free_audio::auv2_wrapper::WrapAsAUV2 {
  explicit ChromaDesktop(AudioComponentInstance instance) : WrapAsAUV2(AUV2_Type::aumu_musicdevice, "", "", 0, instance) {}
};
AUSDK_COMPONENT_ENTRY(ausdk::AUMusicDeviceFactory, ChromaDesktop);
