# Small repairs of clap-wrapper 0.14, made once it is unpacked. Each says why, and fails when its place is gone: then look
# whether a newer clap-wrapper still needs it.
function(repair file from to)
  file(READ ${file} text)
  string(FIND "${text}" "${to}" already)
  if(NOT already EQUAL -1)
    return()
  endif()
  string(FIND "${text}" "${from}" at)
  if(at EQUAL -1)
    message(FATAL_ERROR "${file} has changed: ${from}")
  endif()
  string(REPLACE "${from}" "${to}" text "${text}")
  file(WRITE ${file} "${text}")
endfunction()

# Switched off or ended twice, a VST3 must say no: Steinberg's "Invalid State Transition" and "Repeat Identical State
# Transition" tests.
set(vst3 external/clap-wrapper/src/wrapasvst3.cpp)
repair(${vst3} "  if (!state)
  {
    _os_attached.off()" "  if (!state)
  {
    if (!_active) return kResultFalse;
    _os_attached.off()")
repair(${vst3} "  vst3HostApplication.reset()" "  if (!_plugin) return kResultFalse;
  vst3HostApplication.reset()")

# A host may open a VST3's window before it asks how large it is. The wrapper then took 0 x 0 for its size, and the
# window opened at the smallest it can be.
set(view external/clap-wrapper/src/detail/vst3/plugview.cpp)
repair(${view} "  ensure_ui();
  _extgui->set_parent(" "  ensure_ui();
  if (_rect.getWidth() <= 0 || _rect.getHeight() <= 0) getSize(&_rect);
  _extgui->set_parent(")
# `removed` must take the plug-in's view out of the host's window. The wrapper left it there until the host let go of
# its last reference. (Not by drop_ui: that also makes the wrapper forget a view the host still holds.)
repair(${view} "  _attached = false;
  _window.ptr = nullptr;" "  _attached = false;
#if MAC
  if (_created)
  {
    _extgui->destroy(_plugin);
    _created = false;
  }
#endif
  _window.ptr = nullptr;")
