import test from 'node:test';import assert from 'node:assert/strict';
import {supportsAppleTouchShaderReadiness as supported} from './appleTouchShaderReadiness.ts';
const gl=()=>({isContextLost(){return false},getExtension(){return null},getProgramParameter(){return true},flush(){},fenceSync(){},clientWaitSync(){},deleteSync(){},LINK_STATUS:1,SYNC_GPU_COMMANDS_COMPLETE:2,TIMEOUT_EXPIRED:3,ALREADY_SIGNALED:4,CONDITION_SATISFIED:5});
test('iPad Apple GPU uses capability checks and does not require optional parallel compilation',()=>{assert.equal(supported(true,true,'Apple GPU',gl()),true);});
test('software, unrelated Apple descriptions, desktop and missing WebGL2 operations do not extend readiness',()=>{
 assert.equal(supported(true,true,'SwiftShader',gl()),false);assert.equal(supported(true,true,'Apple M1',gl()),false);
 assert.equal(supported(false,true,'Apple GPU',gl()),false);assert.equal(supported(true,false,'Apple GPU',gl()),false);
 for(const key of Object.keys(gl())){const g=gl();delete g[key];assert.equal(supported(true,true,'Apple GPU',g),false,key);}
});
