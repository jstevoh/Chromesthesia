// What clap-wrapper's build helper would write (wrappedview.mm says how): the names of this plug-in's own window classes.
#pragma once
#define CLAP_WRAPPER_TIMER_CALLBACK chromaDesktopTimer
#define CLAP_WRAPPER_FILL_AUCV chromaDesktopFillView
#define CLAP_WRAPPER_EDITOR_NAME "Chromesthesia Desktop"
#include "detail/auv2/wrappedview.asinclude.mm"

bool fillAudioUnitCocoaView(AudioUnitCocoaViewInfo *viewInfo, std::shared_ptr<Clap::Plugin>) { return chromaDesktopFillView(viewInfo); }
