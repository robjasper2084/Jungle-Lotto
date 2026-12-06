/** Exact source reconstruction for historical tests only. Runtime and native
 * captures never import this module or replace their current source. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fixture from '../../scripts/staged-landmark-merged-source-projection.json' with {type:'json'};
import {reviewedAutonomousWorldSource} from './autonomousWorldSourceProjection.test-support.ts';

type Parent='branch'|'main';
type Edit={offset:number;length:number;parentText:string};
type MergedInput={mergedBlob:string;branch:{parentBlob:string;edits:Edit[]};main:{parentBlob:string;edits:Edit[]}};
type PreviousInput={historicBlob:string;integratedBlob:string;edits:{offset:number;length:number;historicText:string}[]};
const inputs:Readonly<Partial<Record<string,MergedInput>>>=fixture.mergedInputs;
const previous:Readonly<Partial<Record<string,PreviousInput>>>=fixture.previousCollisionInputs;
const blob=(bytes:Buffer)=>createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');

function restore(file:string,bytes:Buffer,input:string,output:string,edits:readonly Edit[]){
 assert.equal(blob(bytes),input,'Exact reviewed merged source '+file);
 let cursor=0;const parts:Buffer[]=[];
 for(const edit of edits){
  assert(Number.isSafeInteger(edit.offset)&&Number.isSafeInteger(edit.length)&&edit.length>=0&&edit.offset>=cursor&&edit.offset+edit.length<=bytes.length,'Invalid merged source projection edit '+file);
  parts.push(bytes.subarray(cursor,edit.offset),Buffer.from(edit.parentText));cursor=edit.offset+edit.length;
 }
 parts.push(bytes.subarray(cursor));const restored=Buffer.concat(parts);
 assert.equal(blob(restored),output,'Exact reviewed parent source '+file);return restored;
}

export function isReviewedMergedSource(file:string,bytes:Buffer){
 const input=inputs[file];return !!input&&blob(reviewedAutonomousWorldSource(file,bytes))===input.mergedBlob;
}

export function mergedParentSource(file:string,bytes:Buffer,parent:Parent){
 const input=inputs[file];assert(input,'No reviewed merged source '+file);
 const target=input[parent];return restore(file,reviewedAutonomousWorldSource(file,bytes),input.mergedBlob,target.parentBlob,target.edits);
}

/** Preserve the branch's prior exact intermediate inputs alongside the newer
 * main receipt. A different input is left for the original strict checker. */
export function previousBranchCollisionSource(file:string,bytes:Buffer):Buffer|undefined{
 const input=previous[file];if(!input||blob(bytes)!==input.integratedBlob)return;
 return restore(file,bytes,input.integratedBlob,input.historicBlob,input.edits.map(edit=>({...edit,parentText:edit.historicText})));
}
