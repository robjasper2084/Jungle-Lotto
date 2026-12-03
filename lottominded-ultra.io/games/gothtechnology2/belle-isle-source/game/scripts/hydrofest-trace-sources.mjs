// Diagnostic-only source receipts. No network, filesystem or environment reads:
// the caller supplies browser response bytes and a reader pinned to its Git SHA.
import {Buffer} from 'node:buffer';
import {createHash} from 'node:crypto';
import path from 'node:path';
import ts from 'typescript';

const MAX_BYTES=32*1024*1024,MAX_SOURCES=2048;
const fail=message=>{throw Error('Hydrofest source binding: '+message);};
const need=(condition,message)=>{if(!condition)fail(message);};
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
function bytesOf(value,label){
 const bytes=typeof value==='string'?Buffer.from(value):Buffer.isBuffer(value)?value:value instanceof Uint8Array?Buffer.from(value.buffer,value.byteOffset,value.byteLength):null;
 need(bytes&&bytes.length<=MAX_BYTES,label+' must be bounded UTF-8 bytes');return bytes;
}
function textOf(bytes,label){try{return new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);}catch{fail(label+' is not UTF-8');}}
function localUrl(value){
 need(typeof value==='string'&&value.length<=8192&&/^http:\/\/127\.0\.0\.1(?::[1-9][0-9]{0,4})?\//.test(value),'expected literal 127.0.0.1 HTTP URL');
 need(!/[\\\u0000-\u0020\u007f]/.test(value),'unsafe URL characters');
 const rawPath=value.slice(value.indexOf('/',7)).split(/[?#]/,1)[0];
 let decoded;try{decoded=decodeURIComponent(rawPath);}catch{fail('malformed URL path encoding');}
 need(!/%(?:2f|5c|00)/i.test(rawPath)&&!decoded.includes('\\')&&!decoded.split('/').some(p=>p==='.'||p==='..'),'URL path traversal or separator escape');
 need(!decoded.includes('//')&&!/[\u0000-\u001f\u007f]/.test(decoded),'ambiguous URL path');
 const url=new URL(value);
 need(url.protocol==='http:'&&url.hostname==='127.0.0.1'&&!url.username&&!url.password&&!url.hash,'foreign or ambiguous URL');
 return {url,file:decoded.slice(1)};
}
export function isHydroScriptResponse(url,mime=''){
 try{const parsed=localUrl(url);return /\.(?:js|mjs|ts)$/.test(parsed.file)||/^(?:text|application)\/javascript(?:\s*;|$)/i.test(mime.trim());}catch{return false;}
}
function kindOf(file){
 if(file.startsWith('node_modules/'))return 'dependency';
 if(file==='@vite/client'||file==='@vite/env')return 'tooling';
 need(!file.startsWith('@'),'unsupported Vite virtual or filesystem module');
 return 'application';
}
function mapReference(body){
 const references=[...body.matchAll(/^[ \t]*\/\/[#@][ \t]*sourceMappingURL[ \t]*=[ \t]*(\S+)[ \t]*$/gm),...body.matchAll(/\/\*[#@][ \t]*sourceMappingURL[ \t]*=[ \t]*(\S+?)[ \t]*\*\//g)];
 need(references.length<=1,'ambiguous sourceMappingURL directives');
 if(!references.length)return null;
 const match=references[0];need(!body.slice(match.index+match[0].length).trim(),'sourceMappingURL is not the final directive');return match[1];
}
function inlineMap(reference){
 const match=/^data:application\/json(?:;charset=utf-8)?;base64,([A-Za-z0-9+/]*={0,2})$/i.exec(reference);
 need(match&&match[1].length<=Math.ceil(MAX_BYTES/3)*4,'unsupported or oversized inline map');
 const bytes=Buffer.from(match[1],'base64');need(bytes.toString('base64')===match[1],'noncanonical source map base64');return bytes;
}
function externalMapUrl(reference,script){
 need(!reference.startsWith('//')&&!/^[a-z][a-z0-9+.-]*:/i.test(reference)&&!reference.includes('\\'),'foreign external source map');
 need(!reference.split(/[?#]/,1)[0].split('/').some(p=>decodeURIComponent(p)==='..'),'external source map traversal');
 const url=new URL(reference,script);localUrl(url.href);
 need(url.origin===script.origin&&url.pathname.endsWith('.map'),'external source map must be same-origin .map');return url.href;
}
function parseMap(bytes){
 const map=JSON.parse(textOf(bytes,'source map'));
 need(map&&map.version===3&&!map.sections&&Array.isArray(map.sources)&&map.sources.length<=MAX_SOURCES&&map.sources.every(s=>typeof s==='string'&&s.length>0&&s.length<=8192),'unsupported source map structure');
 need(typeof map.mappings==='string'&&/^[A-Za-z0-9+/,;]*$/.test(map.mappings)&&Array.isArray(map.names)&&map.names.every(n=>typeof n==='string'),'invalid source map mappings or names');
 need(!map.sourceRoot,'nonempty sourceRoot is not supported');
 need(Array.isArray(map.sourcesContent)&&map.sourcesContent.length===map.sources.length,'source map lacks complete sourcesContent');
 let total=0;for(const content of map.sourcesContent){need(content===null||typeof content==='string','invalid sourcesContent');total+=content===null?0:Buffer.byteLength(content);}need(total<=MAX_BYTES,'source map contents exceed budget');
 return map;
}
function mapFile(source,scriptFile,kind){
 need(!/[\\\u0000-\u001f\u007f?#]/.test(source)&&!source.startsWith('//')&&!/^[a-z][a-z0-9+.-]*:/i.test(source),'foreign or ambiguous map source');
 let decoded;try{decoded=decodeURIComponent(source);}catch{fail('malformed map source encoding');}
 need(!/%(?:2f|5c|00)/i.test(source)&&!decoded.includes('\\'),'map source separator escape');
 if(kind==='application')need(!decoded.split('/').includes('..'),'application map source traversal');
 const file=path.posix.normalize(decoded.startsWith('/')?decoded.slice(1):path.posix.join(path.posix.dirname(scriptFile),decoded));
 need(file&&!file.startsWith('../')&&file!=='.'&&!file.includes('//'),'map source escapes root');
 if(kind==='dependency')need(file.startsWith('node_modules/'),'dependency map source escapes node_modules');
 return file;
}
function syntax(text,file){
 const ast=ts.createSourceFile(file,text,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);
 need(!ast.parseDiagnostics.length,'cannot parse JavaScript for reversible import binding');return ast;
}
function imports(text,file){
 const ast=syntax(text,file),found=[];
 function visit(node){
  let value,kind;
  if(ts.isImportDeclaration(node)){value=node.moduleSpecifier;kind='import';}
  else if(ts.isExportDeclaration(node)&&node.moduleSpecifier){value=node.moduleSpecifier;kind='export';}
  else if(ts.isCallExpression(node)&&node.expression.kind===ts.SyntaxKind.ImportKeyword){value=node.arguments[0];kind='dynamic-import';}
  if(value&&(ts.isStringLiteral(value)||ts.isNoSubstitutionTemplateLiteral(value)))found.push({start:value.getStart(ast),end:value.end,value:value.text,kind});
  ts.forEachChild(node,visit);
 }
 visit(ast);return found.sort((a,b)=>a.start-b.start);
}
function hasImportMetaEnv(original,file){
 let found=false;function visit(node){if(ts.isPropertyAccessExpression(node)&&node.name.text==='env'&&ts.isMetaProperty(node.expression)&&node.expression.keywordToken===ts.SyntaxKind.ImportKeyword&&node.expression.name.text==='meta')found=true;ts.forEachChild(node,visit);}visit(syntax(original,file));return found;
}
function stripViteEnv(mapped,original,file){
 if(!mapped.startsWith('import.meta.env = '))return {text:mapped,offset:0,transforms:[]};
 need(hasImportMetaEnv(original,file),'unexpected Vite environment injection');
 const ast=syntax(mapped,file),first=ast.statements[0];
 need(ts.isExpressionStatement(first)&&ts.isBinaryExpression(first.expression)&&first.expression.operatorToken.kind===ts.SyntaxKind.EqualsToken&&first.expression.left.getText(ast)==='import.meta.env'&&ts.isObjectLiteralExpression(first.expression.right),'non-data Vite environment prefix');
 const prefix=mapped.slice(0,first.end);need(prefix.length<2048&&prefix.endsWith(';'),'unbounded Vite environment prefix');
 let values;try{values=JSON.parse(first.expression.right.getText(ast));}catch{fail('Vite environment is not JSON data');}
 need(first.expression.right.properties.length===Object.keys(values).length,'duplicate Vite environment key');
 const fixed={BASE_URL:'/',DEV:true,MODE:'development',PROD:false,SSR:false};
 need(Object.entries(fixed).every(([key,value])=>values[key]===value),'unexpected Vite environment mode or base');
 const allowed=new Set([...Object.keys(fixed),'VITE_JEFFERSON_PHOTO_PREVIEW','VITE_HYDROFEST_SOURCE_SHA']);
 need(Object.keys(values).every(key=>allowed.has(key)),'unknown Vite environment key');
 if('VITE_JEFFERSON_PHOTO_PREVIEW'in values)need(['png','ktx2'].includes(values.VITE_JEFFERSON_PHOTO_PREVIEW),'unknown Jefferson texture mode');
 if('VITE_HYDROFEST_SOURCE_SHA'in values)need(/^[a-f0-9]{40}$/.test(values.VITE_HYDROFEST_SOURCE_SHA),'invalid declared source SHA');
 return {text:mapped.slice(first.end),offset:first.end,transforms:[{kind:'vite-env-prefix',mappedStart:0,mappedEnd:first.end,originalStart:0,originalEnd:0,sha256:hash(Buffer.from(prefix)),text:prefix,values}]};
}
function allowedImport(original,mapped,script){
 if(original===mapped)return true;
 need(mapped.startsWith('/')&&!mapped.startsWith('//'),'rewritten import is not a Vite root URL');
 const target=new URL(mapped,script);localUrl(target.href);need(target.origin===script.origin,'foreign rewritten import');
 let expected;
 if(/^(?:\.\.?\/|\/)/.test(original)){
  need(!original.startsWith('//')&&!original.includes('\\'),'unsafe original import');
  expected=new URL(original,script);need(expected.origin===script.origin,'foreign original import');
 }else{
  need(/^(?:@[A-Za-z0-9_.-]+\/)?[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*$/.test(original),'unsupported bare import rewrite');
  const flattened=original.replace(/[/:]/g,'_').replace(/\./g,'__');need(flattened.length<=170,'unsupported hashed dependency name');
  expected=new URL('/node_modules/.vite/deps/'+flattened+'.js',script);
 }
 need(target.pathname===expected.pathname&&!target.hash,'rewritten import resolves to a different module');
 const query=new URLSearchParams(target.search),baseline=new URLSearchParams(expected.search);
 for(const key of new Set(baseline.keys())){need(JSON.stringify(query.getAll(key))===JSON.stringify(baseline.getAll(key)),'rewritten import changes source query');query.delete(key);}
 for(const [key,value]of query)need(query.getAll(key).length===1&&((key==='v'&&/^[a-f0-9]{8,64}$/.test(value))||(key==='t'&&/^[0-9]{13}$/.test(value))),'unknown Vite import query');
 return true;
}
function bindJavaScript(mapped,original,file,url){
 if(mapped===original)return [];
 const stripped=stripViteEnv(mapped,original,file),a=imports(original,file),b=imports(stripped.text,file);
 need(a.length===b.length,'import count changed');
 const transforms=[...stripped.transforms];let restored=stripped.text;
 for(let index=a.length-1;index>=0;index--){
  const before=a[index],after=b[index];need(before.kind===after.kind,'import syntax kind changed');allowedImport(before.value,after.value,url);
  const oldText=original.slice(before.start,before.end),newText=stripped.text.slice(after.start,after.end);
  need(newText===oldText||newText===JSON.stringify(after.value),'unrecognized import literal encoding');
  if(oldText!==newText)transforms.push({kind:'import-specifier',syntax:before.kind,originalStart:before.start,originalEnd:before.end,mappedStart:after.start+stripped.offset,mappedEnd:after.end+stripped.offset,originalText:oldText,mappedText:newText,from:before.value,to:after.value});
  restored=restored.slice(0,after.start)+oldText+restored.slice(after.end);
 }
 need(restored===original,'sourcesContent differs from committed code outside known Vite transforms');
 return transforms.sort((a,b)=>a.mappedStart-b.mappedStart);
}
// Conservative HTML tokenizer for fragment-only maps. Full-document maps need
// no fragment reconstruction. Unsupported template/style-attribute variants
// fail closed instead of guessing Vite's proxy index or source offsets.
function htmlModule(html,index){
 const modules=[];let at=0;
 while(at<html.length){
  const start=html.indexOf('<',at);if(start<0)break;
  if(html.startsWith('<!--',start)){const end=html.indexOf('-->',start+4);need(end>=0,'unclosed HTML comment');at=end+3;continue;}
  const tag=/^<\s*([A-Za-z][A-Za-z0-9:-]*)\b/.exec(html.slice(start));
  if(!tag){at=start+1;continue;}
  const name=tag[1].toLowerCase();need(!['template','svg','math','plaintext','noscript'].includes(name),'unsupported HTML proxy container');
  let cursor=start+tag[0].length;const attributes=new Map();
  for(;;){
   while(/\s/.test(html[cursor]??'')&&cursor<html.length)cursor++;
   if(html[cursor]==='>'){cursor++;break;}
   if(html.slice(cursor,cursor+2)==='/>'){cursor+=2;break;}
   const attr=/^([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/.exec(html.slice(cursor));need(attr,'unsupported HTML attributes');
   const key=attr[1].toLowerCase(),value=attr[2]??attr[3]??attr[4]??'';need(!attributes.has(key),'duplicate HTML attribute');attributes.set(key,value);cursor+=attr[0].length;
  }
  need(!attributes.has('style'),'style attributes make proxy indexes ambiguous');
  if(['script','style','textarea','title','xmp','iframe','noembed'].includes(name)){
   const close=new RegExp('</'+name+'\\s*>','ig');close.lastIndex=cursor;const end=close.exec(html);need(end,'unclosed HTML raw-text tag');
   if(name==='script'&&attributes.get('type')==='module'&&!attributes.has('src')&&!attributes.has('vite-ignore')&&end.index>cursor)modules.push({start:cursor,end:end.index,text:html.slice(cursor,end.index)});
   at=close.lastIndex;
  }else at=cursor;
 }
 need(index<modules.length,'HTML proxy index does not identify an inline module');return modules[index];
}

/** Sources are original Git bytes only when bindingStatus is git-bound.
 * sourceMap.bytes and sourceMap.sources[].bytes retain the map exactly served;
 * Vite-import/env receipts never rewrite that map. Offsets are UTF-16 code units.
 * Dependency source identifiers remain opaque: their file/mapSource fields are
 * labels, never filesystem paths. Store their bytes using hash-named artifacts.
 * External maps require a second call with the exact {url,body} response. */
export async function bindHydroSource({url,body,readSource,sourceMapResponse}={}){
 const parsed=localUrl(url),kind=kindOf(parsed.file),bytes=bytesOf(body,'script'),text=textOf(bytes,'script');
 const result={url,kind,bodyBytes:bytes.length,bodySha256:hash(bytes),sourceMap:null,sources:[],transforms:[],bindingStatus:kind==='application'?'external-map-required':kind+'-unbound'};
 const reference=mapReference(text);let mapBytes;
 if(reference?.startsWith('data:')){need(!sourceMapResponse,'unexpected external map response');mapBytes=inlineMap(reference);}
 else if(reference){
  result.externalSourceMapUrl=externalMapUrl(reference,parsed.url);
  if(!sourceMapResponse)return result;
  need(sourceMapResponse.url===result.externalSourceMapUrl,'external map response URL mismatch');mapBytes=bytesOf(sourceMapResponse.body,'external source map');
 }else need(!sourceMapResponse,'map response supplied without directive');
 if(kind==='application'){
  need(typeof readSource==='function','committed source reader is required');
  const proxy=parsed.url.searchParams.has('html-proxy');
  need(/\.(?:js|mjs|ts)$/.test(parsed.file)||(proxy&&/\.html?$/.test(parsed.file)),'unsupported application script path');
  if(proxy)need(parsed.url.searchParams.getAll('html-proxy').length===1&&parsed.url.searchParams.getAll('index').length===1&&/^(?:0|[1-9][0-9]{0,3})\.js$/.test(parsed.url.searchParams.get('index')??''),'ambiguous HTML proxy index');
  const original=bytesOf(await readSource(parsed.file),'committed source'),originalText=textOf(original,'committed source');
  const record={file:parsed.file,bytes:original,sha256:hash(original),gitBound:true};
  if(!mapBytes){need(/\.(?:js|mjs)$/.test(parsed.file)&&bytes.equals(original),'transformed application script has no source map');record.binding='byte-identical-response';result.sources=[record];result.bindingStatus='git-bound';return result;}
  const map=parseMap(mapBytes);need(map.sources.length===1,'ambiguous application source map');
  const file=mapFile(map.sources[0],parsed.file,kind);need(file===parsed.file,'map source is not the requested application file');
  need(typeof map.sourcesContent[0]==='string','application map source content is missing');
  const mapped=map.sourcesContent[0],mappedBytes=Buffer.from(mapped);let transforms=[],range=null;
  if(mapped===originalText)record.binding='byte-identical-map-source';
  else if(proxy){
   range=htmlModule(originalText,Number.parseInt(parsed.url.searchParams.get('index'),10));transforms=bindJavaScript(mapped,range.text,file,parsed.url);
   record.binding='html-inline-script';record.range={start:range.start,end:range.end,offsetUnit:'UTF-16'};
   for(const transform of transforms){transform.originalStart+=range.start;transform.originalEnd+=range.start;}
  }else{
   need(/\.(?:js|mjs)$/.test(parsed.file),'transformed TypeScript map source differs from committed bytes');transforms=bindJavaScript(mapped,originalText,file,parsed.url);record.binding='reversed-vite-transforms';
  }
  // Even full-document maps must refer to an existing inline module, not an
  // arbitrary index paired with a matching HTML document.
  if(proxy&&!range)htmlModule(originalText,Number.parseInt(parsed.url.searchParams.get('index'),10));
  result.sourceMap={bytes:mapBytes,sha256:hash(mapBytes),sources:[{file,mapSource:map.sources[0],bytes:mappedBytes,sha256:hash(mappedBytes),originalSha256:record.sha256,gitBound:true,binding:record.binding,transforms,range:record.range??null}]};
  result.sources=[record];result.transforms=transforms;result.bindingStatus='git-bound';return result;
 }
 if(mapBytes){
  const map=parseMap(mapBytes),seen=new Set();result.sourceMap={bytes:mapBytes,sha256:hash(mapBytes),sources:map.sources.map((source,index)=>{
   need(!/[\u0000-\u001f\u007f]/.test(source),'control character in source identifier');
   const file=kind==='dependency'?source:mapFile(source,parsed.file,kind);need(!seen.has(file),'duplicate source map identifier');seen.add(file);
   const sourceBytes=map.sourcesContent[index]===null?null:Buffer.from(map.sourcesContent[index]);
   return {file,mapSource:source,bytes:sourceBytes,sha256:sourceBytes?hash(sourceBytes):null,gitBound:false,resolution:kind==='dependency'?'opaque-dependency-identifier':'tooling-identifier'};
  })};
 }
 return result;
}
