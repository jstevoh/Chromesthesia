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
