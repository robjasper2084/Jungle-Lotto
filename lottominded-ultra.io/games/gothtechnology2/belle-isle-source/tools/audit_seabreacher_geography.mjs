// Audit actual imported coverage against the existing game map; review only.
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {createShorelineMask,buildSurveyRiverbed} from '../game/src/belle/seabreacherZGeography.mjs';
const [folder,mapPath]=process.argv.slice(2);if(!folder||!mapPath)throw Error('Usage: audit_seabreacher_geography.mjs REVIEW_DIR MAP_JSON');
const [p,r,m]=await Promise.all([readFile(join(folder,'depth-pack.json')),readFile(join(folder,'report.json')),readFile(mapPath)]);
const sha=b=>createHash('sha256').update(b).digest('hex'),pack=JSON.parse(p),report=JSON.parse(r),map=JSON.parse(m);
if(report.status!=='review-only'||report.packSha256!==sha(p)||report.gameMapSha256!==sha(m))throw Error('Receipt and source bytes mismatch');
const mask=createShorelineMask(pack,map),chunks=buildSurveyRiverbed(pack,mask);
if(mask.receipt.surveyed!==report.coveredCells)throw Error('Coverage mismatch');
const summary={...mask.receipt,packSha256:sha(p),gameMapSha256:sha(m),sourceHashes:pack.sources.map(s=>({id:s.id,sha256:s.sha256})),chunks:chunks.length,triangles:chunks.reduce((n,c)=>n+c.indices.length/3,0),approvedDiveCells:0,reviewOnly:true,limitations:'Mapped shoreline/structure exclusions only; actual reef and dynamic collision approval remains outstanding.'};
const {cols,rows,cellSize}=pack,scale=5,width=cols*scale+32,height=rows*scale+92;
const svg=[`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,`<rect width="100%" height="100%" fill="#18262b"/>`,'<text x="16" y="21" fill="#fff" font-size="14" font-family="sans-serif">Detroit River survey / game map alignment</text>','<text x="16" y="40" fill="#c7d4d8" font-size="10" font-family="sans-serif">Teal: candidate cells · ochre: mapped exclusions · gray: no survey</text>',`<rect x="16" y="48" width="${cols*scale}" height="${rows*scale}" fill="#555d61"/>`];
for(let i=0;i<cols*rows;i++){const color=mask.isExcluded(i)?'#b89b70':mask.isCovered(i)?'#369a93':null;if(color)svg.push(`<rect x="${16+(i%cols)*scale}" y="${48+Math.floor(i/cols)*scale}" width="${scale}" height="${scale}" fill="${color}"/>`);}
svg.push(`<text x="16" y="${rows*scale+66}" fill="#e6eeee" font-size="10" font-family="sans-serif">${summary.surveyed} surveyed / ${summary.total} cells · ${summary.wetCandidates} candidates · ${cellSize} m cells · north up</text>`,`<text x="16" y="${rows*scale+81}" fill="#e6eeee" font-size="10" font-family="sans-serif">Review only — approved dive cells: 0</text>`,'</svg>');
await writeFile(join(folder,'geographic-coverage.svg'),svg.join('\n')+'\n');await writeFile(join(folder,'geographic-coverage.json'),JSON.stringify(summary,null,2)+'\n');console.log(JSON.stringify(summary,null,2));
