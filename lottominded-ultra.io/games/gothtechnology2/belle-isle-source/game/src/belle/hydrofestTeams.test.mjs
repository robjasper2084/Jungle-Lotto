import test from 'node:test';import assert from 'node:assert/strict';
import {HYDRO_TEAMS,hydroTeam,recolorHydroPixels} from './hydrofestTeams.mjs';
function teamTests(test,a){
 test('six unique fictional teams and numbers regardless of selected player or grid order',()=>{for(const team of HYDRO_TEAMS){const roster=['rival-4','player','rival-1','rival-3','rival-2','rival-5'].map(id=>hydroTeam(id,team.id));a.equal(new Set(roster.map(t=>t.id)).size,6);a.equal(new Set(roster.map(t=>t.number)).size,6);a.equal(roster[1],team);}});
 test('original hue and neutral markings preserved, other teams change blue pixels',()=>{const src=new Uint8ClampedArray([10,100,230,255,240,240,240,128,240,20,20,255]);const out=recolorHydroPixels(src,'motor-city');a.deepEqual([...out.slice(4)],[...src.slice(4)]);a.ok(out[0]>out[2]);a.deepEqual([...recolorHydroPixels(src,'blue-flame')],[...src]);a.deepEqual([...src],[10,100,230,255,240,240,240,128,240,20,20,255]);});
 test('invalid team, boat and image rejected',()=>{a.throws(()=>hydroTeam('rival-6'));a.throws(()=>hydroTeam('player','unknown'));a.throws(()=>recolorHydroPixels(new Uint8ClampedArray(3),'blue-flame'));});
}
teamTests(test,assert);
