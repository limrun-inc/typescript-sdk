// The complete set of calls the wasm module makes into the browser.
#pragma once
#include <stdint.h>
#define HOST(name) __attribute__((import_module("host"), import_name(#name)))
// Steps for the graphics processor: see Runtime/Layers/Rendering/CommandList.swift.
HOST(draw) void host_draw(const uint8_t *steps, int32_t len);
HOST(text_width) double host_text_width(const uint8_t *face, int32_t faceLen, const uint8_t *text, int32_t textLen);
// Changes to the invisible tree for screen readers and keyboards: see Runtime/Components/Accessibility/SemanticTree.swift.
HOST(describe) void host_describe(const uint8_t *ops, int32_t len);
// Asks for a frame. `ends` is 0 when all that moves will move forever, like a spinner.
HOST(frame) void host_frame(int32_t ends);
// Milliseconds since the page opened.
HOST(now) double host_now(void);
HOST(wake) void host_wake(double ms);
HOST(slept) int32_t host_slept(void);
HOST(call) void host_call(const uint8_t *name, int32_t nameLen, const uint8_t *arg, int32_t argLen);
// Returns the length of the answer, or -1. The answer is copied by host_take.
HOST(ask) int32_t host_ask(const uint8_t *name, int32_t nameLen, const uint8_t *arg, int32_t argLen);
HOST(take) void host_take(uint8_t *out);
HOST(fetch) void host_fetch(int32_t id, const uint8_t *req, int32_t reqLen, const uint8_t *body, int32_t bodyLen);

// Swift's own hooks for every task that becomes ready. Counting them is the only way to see that some still wait. Only
// Runtime/SwiftUI/Host/MainLoop.swift may use this, because each object file has a count of its own.
typedef __attribute__((swiftcall)) void (*host_enqueue)(void *task);
typedef __attribute__((swiftcall)) void (*host_enqueue_hook)(void *task, host_enqueue original);
extern host_enqueue_hook swift_task_enqueueGlobal_hook, swift_task_enqueueMainExecutor_hook;
static inline uint32_t *host_tasks_ready(void) {
  static uint32_t count;
  return &count;
}
static __attribute__((swiftcall)) void host_count_task(void *task, host_enqueue original) {
  ++*host_tasks_ready();
  original(task);
}
static inline uint32_t host_count_tasks(void) {
  swift_task_enqueueGlobal_hook = host_count_task;
  swift_task_enqueueMainExecutor_hook = host_count_task;
  return *host_tasks_ready();
}

// CoreFoundation takes an object of Swift for one of its own if the bits at the place of its type say "none", which is
// chance on 32-bit systems: a first property of 1.0 is enough. Comparing or hashing it, as attributed strings do, then
// calls functions that only crash. This lets them ask the object, as for every other object of Swift.
struct host_cf_class {
  long version;
  const char *name;
  void *init, *copy, *finalize;
  _Bool (*equal)(const void *, const void *);
  unsigned long (*hash)(const void *);
};
extern const struct host_cf_class *_CFRuntimeGetClassWithTypeID(unsigned long type);
extern struct {
  void *type;
  unsigned long (*hash)(const void *);
  _Bool (*equal)(const void *, const void *);
} __CFSwiftBridge;
static inline void host_repair_foundation(void) {
  struct host_cf_class *none = (struct host_cf_class *)_CFRuntimeGetClassWithTypeID(0);
  none->equal = __CFSwiftBridge.equal;
  none->hash = __CFSwiftBridge.hash;
}
