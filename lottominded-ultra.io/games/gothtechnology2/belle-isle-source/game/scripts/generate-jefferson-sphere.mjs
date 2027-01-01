// Optional maintainer tool. The game and its normal build use the checked-in
// bytes. To change the kernel, install Zig 0.13.0 on PATH (or set ZIG to the
// executable's full path), edit jeffersonSphere.c and run from the game folder:
//   node scripts/generate-jefferson-sphere.mjs
//   node scripts/generate-jefferson-sphere.mjs --check
//   node --test src/belle/pilotBounds.test.ts src/belle/jeffersonWalkers.test.ts
import {execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,writeFileSync,rmSync,rmdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';

const zig=process.env.ZIG??'zig',block=4096;
assert.equal(execFileSync(zig,['version'],{encoding:'utf8'}).trim(),'0.13.0');
const tmp=mkdtempSync(join(tmpdir(),'jefferson-sphere-'));
const binary=join(tmp,'sphere.wasm'),object=join(tmp,'sphere.o');
try{
 const symbols=['extend','sphere','bind','inverse','palette','positions','indices','weights'];
 execFileSync(zig,['clang','--target=wasm32-unknown-unknown','-ffreestanding','-O2','-fno-fast-math',
  '-ffp-contract=off','-fno-math-errno','-DBLOCK='+block,'-c','jeffersonSphere.c','-o',object],
  {cwd:fileURLToPath(new URL('.',import.meta.url)),stdio:'inherit'});
 execFileSync(zig,['wasm-ld','--no-entry','--strip-all','-z','stack-size=4096',
  ...symbols.map(name=>'--export='+name),object,'-o',binary],{stdio:'inherit'});
 const bytes=readFileSync(binary),module=new WebAssembly.Module(bytes);
 assert.deepEqual(WebAssembly.Module.imports(module),[]);
 assert.deepEqual(WebAssembly.Module.exports(module).map(e=>e.name).sort(),[...symbols,'memory'].sort());
 const dest=new URL('../src/belle/jeffersonSphereCode.ts',import.meta.url);
 const content='// Generated from scripts/jeffersonSphere.c by scripts/generate-jefferson-sphere.mjs.\n'+
  'export const blockSize='+block+';\n'+
  'export const sphereCode=\''+bytes.toString('base64')+'\';\n';
 if(process.argv.includes('--check'))assert.equal(readFileSync(dest,'utf8').replaceAll('\r\n','\n'),content);
 else writeFileSync(dest,content);
}finally{
 for(const file of [object,binary])rmSync(file,{force:true});
 rmdirSync(tmp);
}
