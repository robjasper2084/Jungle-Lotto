// Project the mapped plots onto the same collision bases as the riding world.
import {readFileSync,writeFileSync} from 'node:fs';
import {ParkTerrain} from '../../src/belle/terrain.ts';
import {districts} from '../../src/belle/detroitGround.ts';
import {alignScottMap} from '../../src/belle/fountainLayout.ts';
import {prepareCoastGuardMap} from '../../src/belle/coastGuard.ts';
import {prepareWaterfrontMap} from '../../src/belle/waterfrontPlan.ts';
import map from '../../public/belle/map.json' with {type:'json'};
import {join} from 'node:path';
const tmp=process.argv[2];
alignScottMap(map);
prepareCoastGuardMap(map);
prepareWaterfrontMap(map);
const terrain=new ParkTerrain(map,true);
const sites=new Map([...map.buildings,...districts.buildings].map(b=>[b.id,b]));
const records={};
for(const id of JSON.parse(readFileSync(join(tmp,'ids.json'),'utf8'))){
 const b=sites.get(id);
 if(!b||records[id])throw Error('Missing or duplicate Jefferson plot '+id);
 const box=terrain.boxes.find(o=>o.points===b.points);
 if(!box)throw Error('No matching collision shape for '+id);
 records[id]={id,base:box.base??2,points:b.points,height:b.height,collider:true};
}
writeFileSync(join(tmp,'sites.json'),JSON.stringify(records));
