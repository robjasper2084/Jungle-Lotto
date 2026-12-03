import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pauseSoftwareStartupScene} from './startupRenderPolicy.ts';
import {createOpenDialogProbe} from './renderDomQueries.ts';

test('software rendering rests behind the chooser or a previously painted paused view',()=>{
 for(const [open,painted] of [[true,false],[false,true],[true,true]] as const)
  assert.equal(pauseSoftwareStartupScene(true,true,false,open,false,painted),true);
 for(const [software,ready,active,open,vr] of [
  [false,true,false,true,false],
  [true,false,false,true,false],
  [true,true,true,true,false],
  [true,true,false,false,false],
  [true,true,false,true,true],
 ] as const)assert.equal(pauseSoftwareStartupScene(software,ready,active,open,vr,false),false);
 for(const [software,ready,riding,vr] of [[false,true,false,false],[true,false,false,false],[true,true,true,false],[true,true,false,true]] as const)
  assert.equal(pauseSoftwareStartupScene(software,ready,riding,false,vr,true),false);
});

test('the real game still owns initial GPU readiness, hover choice, and resumed frame loop',()=>{
 const main=readFileSync(new URL('./main.ts',import.meta.url),'utf8');
 const startup=readFileSync(new URL('./startup.ts',import.meta.url),'utf8');
 assert(main.includes("gpuDebug?.UNMASKED_RENDERER_WEBGL??gameGl.RENDERER"));
 assert(main.includes("pauseSoftwareStartupScene(softwareStartup,prepared,active||starting,startup.pickerOpen"));
 assert(main.includes("renderedPausedRevision===pausedRevision"));
 assert(main.includes("if(!prepared){prepared=true;startup.ready(destinations.length);"));
 assert(main.includes("renderer.setAnimationLoop(frame)"));
 assert(startup.includes("setSoftwarePreview(value:boolean){softwarePreview=value;refreshPreview();}"));
 assert(startup.includes("rideSetup.classList.add('preview-static')"));
 assert(startup.includes("done.onclick=()=>{picker.open=false"));
 assert(startup.includes("if(!ready||leaving)return;leaving=true;preview?.dispose();"));
});

test('the frame policy reads the cached picker without searching the DOM',()=>{
 const main=readFileSync(new URL('./main.ts',import.meta.url),'utf8');
 const startup=readFileSync(new URL('./startup.ts',import.meta.url),'utf8');
 const line=main.split('\n').find(value=>value.includes('if(softwareStartup&&pauseSoftwareStartupScene('));
 assert.ok(line?.includes('startup.pickerOpen'));
 assert.ok(!line?.includes('querySelector'));
 assert.ok(startup.includes('get pickerOpen(){return picker.open;}'));
});

test('open-dialog probe reads live presence synchronously, never a cached boolean',()=>{
 const entries:{hasAttribute:(name:string)=>boolean}[]=[];let collections=0;
 const doc={getElementsByTagName(name:string){assert.equal(name,'dialog');collections++;return entries;}} as unknown as Document;
 const hasOpen=createOpenDialogProbe(doc);
 let flag=false;
 const dialog={hasAttribute(name:string){assert.equal(name,'open');return flag;}};
 assert.equal(hasOpen(),false);entries.push(dialog);assert.equal(hasOpen(),false);
 flag=true;assert.equal(hasOpen(),true);entries.length=0;assert.equal(hasOpen(),false);
 entries.push(dialog);assert.equal(hasOpen(),true);flag=false;assert.equal(hasOpen(),false);
 entries.push({hasAttribute:()=>true});assert.equal(hasOpen(),true);
 assert.equal(collections,1);
});
