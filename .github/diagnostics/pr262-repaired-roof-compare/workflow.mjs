/** Generate only the declared follow-on input/binding changes to the original job. */
import assert from 'node:assert/strict';

export const originalBundle='.github/diagnostics/pr248-roof-compare';
export const supplementalBundle='.github/diagnostics/pr262-repaired-roof-compare';
export const originalWorkflow='.github/workflows/belle-pr248-roof-comparison.yml';
export const executedWorkflow=originalWorkflow;
export const branch='upgrade-redesign-pr262-repaired-roof-comparison-20261128-v2';

function once(source,before,after){
 assert.equal(source.split(before).length,2,'Expected exactly one original workflow fragment: '+before);
 return source.replace(before,after);
}

export function followOnWorkflow(original,pins,binding){
 let source=original;
 source=once(source,"      - '.github/workflows/belle-pr248-roof-comparison.yml'",`      - '.github/workflows/belle-pr248-roof-comparison.yml'\n      - '${supplementalBundle}/**'`);
 source=once(source,"    if: github.event.pull_request.head.ref == 'upgrade-redesign-pr248-roof-comparison-20261126' || github.event.pull_request.head.ref == 'upgrade-redesign-pr249-evidence-transfer-20261127'","    if: github.event.pull_request.head.ref == 'upgrade-redesign-pr248-roof-comparison-20261126' || github.event.pull_request.head.ref == 'upgrade-redesign-pr249-evidence-transfer-20261127'"+` || github.event.pull_request.head.ref == '${branch}'`);
 source=once(source,'          path: diagnostic\n','          path: diagnostic\n          fetch-depth: 2\n');
 source=once(source,'            /'+originalWorkflow+'\n','            /'+originalWorkflow+'\n            /'+supplementalBundle+'/\n');
 source=once(source,'      - name: Preserve the exact diagnostic source before any fixture work','      - name: Preserve the exact follow-on and historical diagnostic sources');
 source=once(source,'          node "$bundle/provenance.mjs" diagnostic "$GITHUB_WORKSPACE/diagnostic" "$out" "$ROOF_DIAGNOSTIC_SHA"',`          node "$GITHUB_WORKSPACE/diagnostic/${supplementalBundle}/provenance.mjs" preserve "$GITHUB_WORKSPACE/diagnostic" "$out" "$ROOF_DIAGNOSTIC_SHA"`);
 for(const mode of ['before','candidate'])source=once(source,'          ref: '+pins.sources[mode].head+'\n','          ref: '+binding.sources[mode].head+'\n');
 source=once(source,'      - name: Verify and extract the single immutable shared asset archive',`      - name: Verify the exact four-file paired application difference
        run: |
          set -euo pipefail
          node "$GITHUB_WORKSPACE/diagnostic/${supplementalBundle}/provenance.mjs" pair "$GITHUB_WORKSPACE/diagnostic" "$GITHUB_WORKSPACE/before" "$GITHUB_WORKSPACE/candidate" "$GITHUB_WORKSPACE/evidence" "$ROOF_DIAGNOSTIC_SHA"
      - name: Verify and extract the single immutable shared asset archive`);
 const tests=source.split('\n').filter(line=>line.startsWith('          node --test '));assert.equal(tests.length,1);
 source=once(source,tests[0],tests[0]+`\n          node --test "$GITHUB_WORKSPACE/diagnostic/${supplementalBundle}/provenance.test.mjs" 2>&1 | tee "$out/follow-on-contract-tests.log"`);
 source=once(source,'      - name: Preserve successful and failed comparison evidence',`      - name: Verify executed follow-on source and paired input binding
        if: always()
        run: |
          set -euo pipefail
          node "$GITHUB_WORKSPACE/diagnostic/${supplementalBundle}/provenance.mjs" verify "$GITHUB_WORKSPACE/diagnostic" "$GITHUB_WORKSPACE/before" "$GITHUB_WORKSPACE/candidate" "$GITHUB_WORKSPACE/evidence" "$ROOF_DIAGNOSTIC_SHA"
      - name: Preserve successful and failed comparison evidence`);
 source=once(source,'          name: belle-pr248-roof-metal-','          name: belle-pr262-repaired-roof-metal-');
 return source;
}
