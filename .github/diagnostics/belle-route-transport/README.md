# Route evidence transport diagnostic

This separate experiment measures original Playwright object transport against a
lossless string transport from the same original browser route-query producer. The codec
is **not wired into any original planner, native walk, performance driver or
application**. All existing workflows remain byte-identical. The experiment
has no frame-time threshold and grants no native walking, graphics or release
acceptance.

The original C4 phone exterior failed its 32-minute budget with three captures.
Its report is retained as source `f2bbbe6945b0a3cdb8f6d68d7cf490cc1bc45576`, tree
`a5cfdf89e7f061b18b7f457f61f58e3896e9f81b`, original report SHA-256
`0ec62f7b69cc50b82b4ca1cfd0ca3b47bb6f7410ead4b0668b856f14dc9c1c4a`.
The frozen fixture is an explicit subset of that report, not reconstructed
missing evidence and not a replacement for its failure.

## What is compared

The original collision source reconstructs 6,085 original flight solids and 90
boulders. It regenerates the exact retained longest pre-W body sweep plus both
supplemental stopping lanes, checking every serialized native field. The
original preparation helper also generates the largest ground and body/stopping
request for the retained selected Conservatory-front grid. A fourth workload
is the original first 10,000-point grid chunk. The producer, original query
limits, body/corridor dimensions and all raw samples remain unchanged.

A separate Vite-served page imports the unchanged `ParkTerrain`,
`readStagedRouteGround` and `readStagedRouteSweeps` source modules. It reconstructs
the same original terrain using the host's exact augmented map and ordered solid
receipts. The exact 90 entries present in the original terrain's boulder map go
through `registerBoulders`, which adds each to flight solids exactly once. The
separate 233 rock-shaped flight solids remain flight-only; all 6,085 additions
keep their original order. No collider category is inferred from appearance.
The geometry is frozen, and no actor, animation or game rendering loop runs.
This uses the original source reconstruction's `ParkTerrain(map)` configuration,
without a mainland-mode extension; it is not a complete running native scene.

Both transport modes call that same actual original producer with identical
retained requests. A separately retained preflight binds each browser result
to the original host source result and the native fixture. Each call records
the original producer's elapsed browser time; Node also records full elapsed
producer-and-transfer time, including encode/decode. The two clocks' timestamps
are not joined. Four trials per mode alternate original-object-first and
string-first. Every preflight, trial and error is retained; the original internal
polygon cache may warm normally. No fastest-only selection or unchanged-source
native retry occurs.

The source result, exact request, each complete returned result and encoded
wire string are saved by content hash. Node V8 serialization preserves special
numbers, undefined fields, cycles and shared object identity in the `.v8`
artifacts. Each trial references its complete object file; identical content is
stored once. Independent replay can read these with `node:v8.deserialize()`.
The benchmark compares full values, array/property order and the complete
object-sharing pattern. Mismatched outputs and decoding failures retain their
available raw wire/result before the experiment stops.
Each workload retrieves the producer's existing call/timing/error records in
a bounded `finally`, including after a failed transfer. This read never invokes
the producer again. A blocked instrumentation read is explicitly incomplete;
no record is invented. Errors are persisted before cleanup. Browser and server
close attempts are separately bounded and recorded, so a stalled close cannot
erase the original failure or prevent the diagnostic upload step indefinitely.

## Codec contract

The helper calls the selected original producer once with the complete original
argument. It transfers ordinary source result arrays as one JSON string and
explicitly represents `-0`, `NaN`, both infinities and own undefined fields.
Scalar marker collisions, shared objects, cycles and non-plain objects fall
back to original Playwright value transport without calling the producer again.
The helper has no cross-request state or collision/terrain cache. It does not
deduplicate or omit any result sample.

This is a purpose-bound route-result codec. Source route results consist of
ordinary data fields. It is not a serializer for arbitrary effectful getters or
custom `toJSON()` callbacks. The unchanged source and complete real workload
checks bind that domain. Producer exceptions occur before encoding and retain
their original message/error. Existing 20,000-point and 2,000-segment limits
remain the producer's responsibility.

## Environment and interpretation

The new workflow uses the same `macos-15`, Node 24, root lockfile, `npm ci`,
`npx playwright install chrome`, headed `channel: 'chrome'` launch and
`--use-angle=metal` flag as the original native harness. Locked Playwright is
1.61.1. The actual browser version and source identities are recorded. A separate
WebGL2 context verifies an observed Metal renderer and rejects software fallback
before timing; that context is then released. This context probe does not certify
full-scene graphics output or the original sustained frame-time acceptance.

The diagnostic retains a 60-second collection deadline per main transfer,
a 10-second final instrumentation-read bound, a 5-second bound per cleanup,
a 15-minute measurement step and a 25-minute job budget. These are separate
diagnostic completion limits; no original deadline or acceptance predicate is
changed. A successful job means source/codec/output checks completed. It does
not by itself establish that the string path is faster, solve the phone walk
deadline, clear old failures or permit merge/deployment.

The local environment contains Playwright but no usable Chromium binary.
The existing Chromium wrapper points to a missing executable, and the normal
isolated Playwright browser installation was blocked by the network. Those
failed attempts are retained in the local handoff. No local protocol timing is
claimed. The new diagnostic supplies the missing controlled measurement before
any proposal to wire the codec into a native proof driver.

Run the portable contracts with:

```sh
node --test .github/diagnostics/belle-route-transport/transport.test.mjs
```

On the original native Mac installation, run:

```sh
node .github/diagnostics/belle-route-transport/benchmark.mjs
```
