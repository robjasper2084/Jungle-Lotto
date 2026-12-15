# MacArthur Bridge — source-bound lossless optimization sequence

**Status: attribution pending. Diagnostic-only, no runtime change, no release approval.**

The confirmed uninstrumented full-desktop 90-second ride at the PR #365 integration
reported p95 **83.6 ms**, **four >250 ms intervals**, and a worst frame **4,816.7 ms**
near **(x=394, z=712)**. The original report lacks per-operation GL hooks. The
staged-architecture version also failed. These are frame-gap/CPU-phase
observations, **not causal attribution** to any individual shader, draw, texture,
buffer, or tree.

## Immutable source and evidence

- Current-main reference tested by diagnostic PR #370: `2bdcbeffb0488c16b660a7da6508d5aff3175884`.
- Original driver Git blob: `98b3746fbee0366667bc25499fbb77503eccb33f`.
- Read PR #370's **original full report** and `attribution-summary.json`. Its
  `?profile=manual` CPU hooks add overhead, so its timings are **not**
  comparable to uninstrumented native acceptance.
- To triage: `node scripts/macarthur-lossless-sequence.mjs attribution-summary.json`.
  Incomplete coverage/source binding or no reproduced bridge stall fails closed.
- The generated `candidateFamily` is a **hypothesis**, never proof of a fix.
  Distinguish a current callback from the previous eligible callback. Direct draw
  includes nested GL calls; **do not sum** the inclusive operation costs.

## Ordered changes — only one isolated candidate at a time

| If measured dominant operation is... | Next permitted *lossless candidate* | Reject |
| --- | --- | --- |
| `directDraw`, `draw` | Inspect existing `StaticPaletteBatch`, `staticArchitectureBatch` and `macArthurSpanCulling`. Batch only identical immutable meshes with identical materials, draw-order, shadows, per-view culling and collision source. | Broad occlusion heuristics, altered near-camera silhouettes, missing shadow casters or reordered transparent surfaces |
| `bufferData`, `bufferSubData` | Identify exact buffer and first-use upload; pre-allocate or stage **identical bytes** before the crossing. Measure upload counts and native CPU time before/after. | Claims that WebGL synchronous `bufferData` itself becomes asynchronous, attribute-content mutation, unmeasured buffering |
| `textureUpload` | Use existing `warmObjectTextures` to ensure **the same full-resolution textures and mipmaps** are resident before bridge exposure. | Mipmap bias, compressed replacements, resolution reductions, anisotropy changes or texture filtering changes |
| `programCompile`, `programLink`, `programStatus`, `programUse` | Identify exact shader/light/shadow/instanced variant absent from existing `SceneWarmup`, `warmLandmarkPrograms`, and `KHR_parallel_shader_compile` preparation. Extend that bounded startup warmup only. | Invented WebGL PSO cache or uncontrolled compile calls during active play |
| `matrix` | Inspect only genuinely static transform ownership and existing `cacheStaticLocalTransform`. Freeze local matrices only after final placement and prove native world/shadow matrices and collision sweeps identical. | Global dirty flags or detaching moving parents/animated bones |
| No long GL call | Obtain renderer/GPU-process scheduler joins and browser callback evidence; look for externally imposed waits before changing gameplay. | Deferring required simulation or using an unproven GPU wait as an application optimization |

Any change to buffer residency, visibility, startup work or draw scheduling must
be tested as its **own separate draft PR**, not bundled with other experiments.
Keep unfavorable samples, original source SHA, all UI/trusted input receipts and
unfiltered diagnostic reports. Retain fallback behavior if a platform lacks
required WebGL extensions; never silently lower High/Ultra.

## Unchanged native acceptance

- Exact compiled full desktop **High** game, native Chrome/Metal, **90 seconds** of
  original trusted input, **p95 <= 50 ms** and **zero intervals >250 ms**.
- Repeat bridge entry, midpoint, exit and island landing; no unexplained 2 s+
  renderer submission spikes and no hidden-frame truncation.
- Exact High **and** Ultra pixels, geometry/material inputs, matrix/color/shadow
  uniforms, shadows, reflections, collision contacts and sweeps. Include genuine
  camera-matched images at the same frames and all four cinematic modes.
- Original full phone checks, touch UI and no graphics-context loss.
- Physical **M1 iPad Pro 11-inch**, full High, 90-second ride; emulated or
  SwiftShader/ANGLE-Metal viewport numbers cannot certify the hardware.
- Do not merge, enable auto-merge or deploy before all original independent
  gates pass. PR #370 and this test-only PR are diagnostics, not release fixes.

Run the parser unit tests with:
`node --test scripts/macarthur-lossless-sequence.test.mjs`.
