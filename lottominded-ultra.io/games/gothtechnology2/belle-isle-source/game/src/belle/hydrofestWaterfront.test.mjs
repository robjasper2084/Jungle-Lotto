import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DETROIT_CANDIDATE,TRAINING_COURSE} from './hydrofestDetroitCourse.mjs';
import {planWaterfrontBuildings,waterfrontBoxAllowed,isWaterfrontMesh,WATERFRONT_ASSETS} from './hydrofestWaterfront.mjs';
function waterfrontTests(test,assert,map){
 test('reuse only existing skyline architecture and yacht exterior, not land/interior/marina',()=>{assert.equal(WATERFRONT_ASSETS.length,2);assert.equal(isWaterfrontMesh('skyline','Detroit Skyline • Detroit limestone'),true);assert.equal(isWaterfrontMesh('skyline','Detroit Skyline • Detroit riverbank'),false);assert.equal(isWaterfrontMesh('yacht','DYC exterior DYC warm ivory stucco'),true);assert.equal(isWaterfrontMesh('yacht','DYC interior DYC dark oak'),false);assert.equal(isWaterfrontMesh('yacht','DYC marina DYC dark oak'),false);});
 test('world AABB guard excludes racing corridor and includes known Detroit exterior',()=>{const p=DETROIT_CANDIDATE.coursePoint(400);assert.equal(waterfrontBoxAllowed({minX:p.x-5,maxX:p.x+5,minZ:p.z-5,maxZ:p.z+5}),false);assert.equal(waterfrontBoxAllowed({minX:2260.23,maxX:2369.94,minZ:-280.3,maxZ:-187.41}),true);assert.equal(waterfrontBoxAllowed({minX:NaN,maxX:0,minZ:0,maxZ:1}),false);});
 test('actual mapped facade plan is deterministic and keeps training unchanged',()=>{const buildings=planWaterfrontBuildings(map);assert.ok(buildings.length>=30);assert.deepEqual(buildings,planWaterfrontBuildings(map));assert.equal(planWaterfrontBuildings(null,TRAINING_COURSE).length,0);assert.ok(buildings.some(b=>b.name==='Jeffersonian Apartments'));});
}
waterfrontTests(test,assert,JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8')));
