// Steinberg's own tests of a VST3 (the SDK's testsuite, which its `validator` runs), as a command:
//   chroma-vst3-test <the .vst3>
#include "public.sdk/source/vst/hosting/hostclasses.h"
#include "public.sdk/source/vst/hosting/module.h"
#include "public.sdk/source/vst/hosting/plugprovider.h"
#include "public.sdk/source/vst/hosting/processdata.h"
#include "public.sdk/source/vst/testsuite/vsttestsuite.h"
#include "public.sdk/source/vst/utility/stringconvert.h"
#include "pluginterfaces/base/funknownimpl.h"
#include <cstdio>
#include <string>

namespace Steinberg {
DEF_CLASS_IID(ITest)
DEF_CLASS_IID(ITestResult)
DEF_CLASS_IID(ITestFactory)
} // namespace Steinberg

using namespace Steinberg;
using namespace Steinberg::Vst;

struct Result : U::Implements<U::Directly<ITestResult>> {
  std::string words;
  void PLUGIN_API addErrorMessage(const tchar *text) override { words += "      ! " + StringConvert::convert(text) + "\n"; }
  void PLUGIN_API addMessage(const tchar *text) override { if (tells) words += "      " + StringConvert::convert(text) + "\n"; }
  bool tells = false;
};

int main(int count, char **args) {
  std::string why;
  const auto module = count > 1 ? VST3::Hosting::Module::create(args[1], why) : nullptr;
  if (!module) { std::fprintf(stderr, "FAIL  it is not loaded: %s\n", why.c_str()); return 1; }
  auto host = owned(new HostApplication());
  module->getFactory().setHostContext(host);
  PluginContextFactory::instance().setPluginContext(host);
  TestingPluginContext::set(host);
  int ran = 0, failed = 0;
  for (const auto &info : module->getFactory().classInfos()) {
    if (info.category() != kVstAudioEffectClass) continue;
    std::printf("%s %s by %s, %s\n", info.name().c_str(), info.version().c_str(), info.vendor().c_str(), info.subCategoriesString().c_str());
    auto provider = owned(new PlugProvider(module->getFactory(), info, true));
    if (!provider->initialize()) { std::fprintf(stderr, "FAIL  it does not begin\n"); return 1; }
    const auto one = [&](ITest *test, const char *more = "") {
      const IPtr<ITest> kept = owned(test);
      Result result;
      const bool isUp = test->setup(), isRight = isUp && test->run(&result);
      test->teardown();
      ran++;
      failed += !isRight;
      const auto *named = dynamic_cast<TestBase *>(test);
      std::printf("%s  %s%s\n%s", isRight ? "ok  " : "FAIL", named ? named->getName() : "", more, isRight ? "" : result.words.c_str());
      std::fflush(stdout);
    };
    ITestPlugProvider *p = provider;
    one(new EditorClassesTest(p));
    one(new ScanBussesTest(p));
    one(new ScanParametersTest(p));
    one(new MidiMappingTest(p));
    one(new MidiLearnTest(p));
    one(new UnitInfoTest(p));
    one(new UnitStructureTest(p));
    one(new ProgramInfoTest(p));
    one(new TerminateInitializeTest(p));
    one(new NoteExpressionTest(p));
    one(new KeyswitchTest(p));
    one(new ParameterFunctionNameTest(p));
    one(new ValidStateTransitionTest(p, kSample32));
    // This one begins with a plug-in that is made but not begun, as its own words say, and leaves it so.
    provider->getComponentPtr()->terminate();
    one(new InvalidStateTransitionTest(p));
    provider->getComponentPtr()->initialize(host);
    one(new RepeatIdenticalStateTransitionTest(p));
    one(new BusConsistencyTest(p));
    one(new BusInvalidIndexTest(p));
    one(new BusActivationTest(p));
    one(new CheckAudioBusArrangementTest(p));
    one(new SideChainArrangementTest(p));
    one(new SuspendResumeTest(p, kSample32));
    one(new SpeakerArrangementTest(p, kSample32, SpeakerArr::kStereo, SpeakerArr::kStereo));
    one(new ProcessContextRequirementsTest(p));
    one(new ProcessTest(p, kSample32));
    one(new ProcessThreadTest(p, kSample32));
    one(new ProcessTailTest(p, kSample32));
    one(new ProcessInputOverwritingTest(p, kSample32));
    one(new SilenceFlagsTest(p, kSample32));
    one(new SilenceProcessingTest(p, kSample32));
    one(new VariableBlockSizeTest(p, kSample32));
    one(new ProcessFormatTest(p, kSample32));
    one(new FlushParamTest(p, kSample32));
    one(new FlushParamTest2(p, kSample32));
    one(new FlushParamTest3(p, kSample32));
    one(new BypassPersistenceTest(p, kSample32));
    for (const int32 every : {100, 64, 1, 7, 16}) for (const int32 slope : {1, 4, 0}) for (const bool isExact : {true, false})
      one(new AutomationTest(p, kSample32, every, slope, isExact), (", every " + std::to_string(every) + " samples, " + std::to_string(slope) + (isExact ? ", exact" : "")).c_str());
  }
  TestingPluginContext::set(nullptr);
  std::printf("%d of %d tests pass\n", ran - failed, ran);
  return failed || !ran ? 1 : 0;
}
