import {unzlibSync,zlibSync} from './vendor/fflate.js';
const dec=new TextDecoder('utf-16le'),ascii=new TextDecoder();
export const concat=(parts)=>{let n=0;for(const x of parts)n+=x.length;const out=new Uint8Array(n);let p=0;for(const x of parts){out.set(x,p);p+=x.length;}return out;};
export function utf16(s){const b=new Uint8Array(s.length*2),v=new DataView(b.buffer);for(let i=0;i<s.length;i++)v.setUint16(i*2,s.charCodeAt(i),true);return b;}
export class Reader{constructor(b){this.b=b;this.v=new DataView(b.buffer,b.byteOffset,b.byteLength);this.p=0;}take(n){if(!Number.isSafeInteger(n)||n<0||this.p+n>this.b.length)throw Error('文件长度或结构异常，已停止解析');const a=this.b.subarray(this.p,this.p+n);this.p+=n;return a;}u8(){return this.take(1)[0];}u16(){const p=this.p;this.take(2);return this.v.getUint16(p,true);}u32(){const p=this.p;this.take(4);return this.v.getUint32(p,true);}u64(){const p=this.p;this.take(8);const n=Number(this.v.getBigUint64(p,true));if(!Number.isSafeInteger(n))throw Error('文件数值超出支持范围');return n;}num(w){return w===8?this.u64():this.u32();}}
export const num=(n,w=4)=>{const b=new Uint8Array(w),v=new DataView(b.buffer);if(w===8)v.setBigUint64(0,BigInt(n),true);else if(w===2)v.setUint16(0,n,true);else v.setUint32(0,n,true);return b;};
const keys=[[23,81,170,213,30,54,74,27,254,96,116,231,208,133,7,104],Array.from(new TextEncoder().encode('bns_obt_kr_2014#')),Array.from(new TextEncoder().encode('ja#n_2@020_compl'))];
function unpack(b,enc,comp,key,size){if(enc)b=new globalThis.aesjs.ModeOfOperation.ecb(key).decrypt(b);if(comp){if((b[0]&15)!==8||((b[0]<<8|b[1])%31)!==0)throw Error("解密密钥不匹配");b=unzlibSync(b);}if(size!==undefined&&b.length<size)throw Error('解包长度不匹配');return size===undefined?b:b.slice(0,size);}
function pack(b,enc,comp,key){let d=comp?zlibSync(b,{level:6}):b;const shear=d.length;if(enc){const p=new Uint8Array(d.length+16-d.length%16);p.set(d);d=new globalThis.aesjs.ModeOfOperation.ecb(key).encrypt(p);}return{data:d,shear};}
export function readDat(b){if(ascii.decode(b.subarray(0,8))!=='UOSEDALB')throw Error('不是剑灵 DAT 文件（缺少 UOSEDALB 文件头）');let last;for(const width of [8,4])for(const key of keys){try{const r=new Reader(b);r.p=8;const version=r.u32();if(![2,3].includes(version))throw Error('不支持的 DAT 版本 '+version);r.take(5);r.num(width);const count=r.num(width);if(count<1||count>100000)throw Error('文件数量异常');const comp=r.u8(),enc=r.u8();if(version===3)r.take(128);r.take(62);const sizesPos=r.p,ts=r.num(width),tu=r.num(width);if(tu>50000000)throw Error('文件表过大');const table=unpack(r.take(ts),enc,comp,key,tu);r.num(width);const base=r.p;const tr=new Reader(table),entries=[];for(let i=0;i<count;i++){const n=tr.num(width);if(n>4096)throw Error('路径长度异常');const path=dec.decode(tr.take(n*2));const flags=tr.take(4).slice(),un=tr.num(width),sh=tr.num(width),st=tr.num(width),off=tr.num(width),padding=tr.take(60).slice();if(base+off+st>b.length)throw Error('文件偏移异常');entries.push({path,flags,un,sh,st,off,padding,raw:b.subarray(base+off,base+off+st)});}return{version,width,key,comp,enc,header:b.slice(0,sizesPos),entries,extract(e){return unpack(e.raw,e.flags[2],e.flags[1],key,e.un);}};}catch(e){last=e;}}throw Error('无法解包此 DAT：版本或加密方式不受支持。'+last.message);}
export function writeDat(dat,replacements){const bodies=[],table=[];let offset=0,sharedSize=0;for(const e of dat.entries){const b=replacements.get(e.path);const p=b?pack(b,e.flags[2],e.flags[1],dat.key):{data:e.raw,shear:e.sh};table.push(num(e.path.length,dat.width),utf16(e.path),e.flags,num(b?b.length:e.un,dat.width),num(p.shear,dat.width),num(p.data.length,dat.width),num(offset,dat.width),e.padding);bodies.push(p.data);offset+=p.data.length;sharedSize+=p.shear;}const t=concat(table),tp=pack(t,dat.enc,dat.comp,dat.key).data;const h=dat.header.slice();const hv=new DataView(h.buffer);dat.width===8?hv.setBigUint64(17,BigInt(sharedSize),true):hv.setUint32(17,sharedSize,true);const base=h.length+dat.width*3+tp.length;return concat([h,num(tp.length,dat.width),num(t.length,dat.width),tp,num(base,dat.width),...bodies]);}
function strings(b){const s=dec.decode(b).split('\0');if(s.at(-1)==='')s.pop();return s;}
const han=s=>/[\u3400-\u9fff]/.test(s.replace(/<[^>]*>/g,''));
export function readBin(b,width=8,compact=false){const r=new Reader(b);if(ascii.decode(r.take(8))!=='TADBOSLB')throw Error('无法识别 localfile.bin 文件头');r.take(4);r.take(width===8?13:9);const listCount=r.num(width);if(listCount<1||listCount>10000)throw Error('BIN 表数量异常');const h1=r.num(width);r.num(width);r.num(width);r.take(62);if(listCount>=20)r.take(h1);const prefix=b.slice(0,r.p),lists=[],records=[];let row=0;
 for(let l=0;l<listCount;l++){const start=r.p,head=r.take(7).slice(),size=r.u32(),end=r.p+size;if(end>b.length)throw Error('BIN 表长度异常');const comp=r.u8(),groups=[];if(comp){if(comp>1)r.p--;const count=r.u32(),unknown=r.u16();if(count>2000000)throw Error('BIN 分块数异常');for(let g=0;g<count;g++){const gs=r.p,ids=r.take(16).slice(),packed=r.take(r.u16()),un=r.u16(),cnt=r.u32();if(cnt>32768)throw Error('BIN 分块记录数异常');const offsets=Array.from({length:cnt},()=>r.u16());const payload=unzlibSync(packed);if(payload.length!==un)throw Error('BIN 解压长度异常');const fields=[];for(let j=0;j<cnt;j++){const off=offsets[j],en=offsets[j+1]??un;if(off+12>en)throw Error('BIN 字段越界');const fr=new Reader(payload);fr.p=off+4;const fs=fr.u32();if(fs<12||off+fs>en)throw Error('BIN 字段长度异常');const field=payload.subarray(off,off+fs),lookup=payload.subarray(off+fs,en);const words=strings(lookup);const f={field,lookup,words};if(!compact)fields.push(f);if(head[0]===1&&[28,36].includes(fs)&&words.length>=2){const id=new DataView(field.buffer,field.byteOffset,field.byteLength).getBigUint64(8,true).toString();const rec={index:row++,alias:words[0],source:words[1],id,table:new DataView(head.buffer,head.byteOffset,head.byteLength).getUint16(1,true)};if(!compact)f.record=rec;records.push(rec);}}
 if(!compact)groups.push({ids,fields,raw:b.subarray(gs,r.p)});}lists.push({head,comp,unknown,groups,tail:b.slice(r.p,end),raw:b.slice(start,end)});}else lists.push({head,raw:b.slice(start,end)});r.p=end;}
 if(!records.length)throw Error('此 BIN 中没有找到可支持的文本表');return{prefix,lists,records,suffix:b.slice(r.p),width,byteLength:b.length};}
const maxGroupBytes = 32768;

function encodeGroup(fields, ids) {
  const chunks = [];
  const offsets = [];
  let size = 0;
  for (const {field, lookup} of fields) {
    offsets.push(num(size, 2));
    chunks.push(field, lookup);
    size += field.length + lookup.length;
  }
  const packed = zlibSync(concat(chunks), {level: 6});
  if (size > maxGroupBytes || packed.length > 65535) {
    throw Error('文本分块超过客户端支持的容量。');
  }
  return concat([ids, num(packed.length, 2), packed, num(size, 2), num(fields.length), ...offsets]);
}

function writeGroups(fields, ids) {
  const runs = [];
  let run = [];
  let size = 0;
  for (const field of fields) {
    const length = field.field.length + field.lookup.length;
    if (length > maxGroupBytes) throw Error('单条译文超过客户端文本容量，请缩短译文。');
    if (size + length > maxGroupBytes) {
      runs.push(run);
      run = [];
      size = 0;
    }
    run.push(field);
    size += length;
  }
  if (run.length) runs.push(run);
  if (runs.length === 1) return [encodeGroup(run, ids)];
  const fieldId = field => field.field.subarray(8, 16);
  const idValue = bytes => new DataView(bytes.buffer, bytes.byteOffset, 8).getBigUint64(0, true);
  if (!fields.length || idValue(fieldId(fields[0])) !== idValue(ids.subarray(0, 8)) ||
      idValue(fieldId(fields.at(-1))) !== idValue(ids.subarray(8))) {
    throw Error('无法保留此文本分块的编号范围。');
  }
  for (let i = 1; i < fields.length; i++) {
    if (idValue(fieldId(fields[i])) <= idValue(fieldId(fields[i - 1]))) {
      throw Error('分块编号顺序异常，已停止导出。');
    }
  }
  return runs.map(fields => encodeGroup(fields, concat([
    fieldId(fields[0]), fieldId(fields.at(-1))
  ])));
}

export function writeBin(bin, translations) {
  const lists = bin.lists.map(list => {
    if (!list.groups) return list.raw;
    let changed = false;
    const groups = list.groups.flatMap(group => {
      let groupChanged = false;
      const fields = group.fields.map(entry => {
        const record = entry.record;
        const text = record ? translations.get(record.index) : undefined;
        if (text === undefined || text === record.source) return entry;
        groupChanged = true;
        const words = entry.words.slice();
        words[1] = text;
        const lookup = utf16(words.join('\0') + '\0');
        const field = entry.field.slice();
        const view = new DataView(field.buffer, field.byteOffset, field.byteLength);
        const lengthOffset = field.length === 36 ? 24 : 20;
        view.setUint32(lengthOffset, (text.length + 1) * 2, true);
        view.setUint32(lengthOffset + 4, (words[0].length + 1) * 2, true);
        return {field, lookup};
      });
      if (!groupChanged) return [group.raw];
      changed = true;
      return writeGroups(fields, group.ids);
    });
    if (!changed) return list.raw;
    const body = concat([
      ...(list.comp === 1 ? [Uint8Array.of(1)] : []),
      num(groups.length), num(list.unknown, 2), ...groups, list.tail
    ]);
    return concat([list.head, num(body.length), body]);
  });
  const output = concat([bin.prefix, ...lists, bin.suffix]);
  const width = bin.width;
  const header = new DataView(output.buffer, output.byteOffset, output.byteLength);
  const oldSize = width === 8 ? Number(header.getBigUint64(17, true)) : header.getUint32(17, true);
  const sizeBias = bin.byteLength - oldSize;
  if (!Number.isSafeInteger(sizeBias) || sizeBias < 0 || sizeBias > bin.prefix.length + 32) {
    throw Error('无法识别文本表总长度字段，已停止导出。');
  }
  const updatedSize = output.length - sizeBias;
  if (width === 8) header.setBigUint64(17, BigInt(updatedSize), true);
  else header.setUint32(17, updatedSize, true);
  return output;
}
export function openFile(bytes,name,compact=false){if(ascii.decode(bytes.subarray(0,8))==='UOSEDALB'){const dat=readDat(bytes),e=dat.entries.find(x=>/localfile(?:64)?\.bin$/i.test(x.path));if(!e)throw Error('DAT 中没有 localfile64.bin');const bin=readBin(dat.extract(e),dat.width,compact);return{name,bytes,dat,bin,entry:e,records:bin.records};}if(ascii.decode(bytes.subarray(0,8))==='TADBOSLB'){let bin;try{bin=readBin(bytes,8,compact);}catch{bin=readBin(bytes,4,compact);}return{name,bytes,bin,records:bin.records};}throw Error('请选择 local64.dat 或 localfile64.bin 文件');}
// Translate literal words only; markup attributes contain resource references.
export function visibleText(source){return source
 .replace(/<!--[\s\S]*?-->/g,' ')
 .replace(/\\[nrt]/g,' ')
 .replace(/<\/?[A-Za-z_](?:[^<>"']|"[^"]*"|'[^']*')*>/g,' ')
 .replace(/\$?\{[^{}]*\}/g,' ')
 .replace(/%(?:\d+\$)?[-+0 #]*(?:\d+|\*)?(?:\.\d+)?[a-zA-Z%]|%\d+|\$\d+/g,' ')
 .replace(/&#(?:x[0-9a-f]+|\d+);/gi,m=>{const h=m[2].toLowerCase()==='x';const n=parseInt(m.slice(h?3:2,-1),h?16:10);return n<=0x10ffff?String.fromCodePoint(n):' ';})
 .replace(/&[A-Za-z][A-Za-z0-9]*;/g,' ');}
export const hasTranslatableText=source=>/\p{L}/u.test(visibleText(source));
const normalize=s=>s.replace(/\s+/g,' ').trim();
const koreanPattern=/[\uac00-\ud7af\u1100-\u11ff\u3130-\u318f]/;
// Keep protected tokens and all non-Korean text in their exact original positions.
function literalParts(source){
 const protectedToken=/<(?:[^<>"']|"[^"]*"|'[^']*')*>|\$?\{[^{}]*\}|%(?:\d+\$)?[-+0 #]*(?:\d+|\*)?(?:\.\d+)?[a-zA-Z%]|%\d+|\$\d+|&(?:#x[0-9a-f]+|#\d+|[A-Za-z][A-Za-z0-9]*);|\\[nrt]/gi;
 const parts=[];let last=0;
 for(const match of source.matchAll(protectedToken)){parts.push({start:last,end:match.index,text:source.slice(last,match.index)});last=match.index+match[0].length;}
 parts.push({start:last,end:source.length,text:source.slice(last)});return parts;
}
export function koreanSegments(source){return literalParts(source).flatMap((part,slot)=>{
 if(!koreanPattern.test(part.text))return[];
 const lead=part.text.length-part.text.trimStart().length,tail=part.text.length-part.text.trimEnd().length;
 return[{slot,start:part.start+lead,end:part.end-tail,text:part.text.trim()}];
});}
export function translationSegments(source,translation=''){
 const translated=translation?literalParts(translation):[];
 return koreanSegments(source).map((part,index)=>({...part,index,translation:translation?(translated[part.slot]?.text.trim()??''):''}));
}
export function applyKoreanTranslation(source,texts){
 const parts=koreanSegments(source);if(!Array.isArray(texts)||texts.length!==parts.length)throw Error('译文片段数量与原文不一致');
 if(texts.some(t=>typeof t!=='string'))throw Error('译文必须为文字');
 if(texts.every(t=>!t.trim()))return'';
 if(texts.some(t=>!t.trim()))throw Error('请填写本条的所有韩文片段后保存');
 let out=source;
 for(let i=parts.length-1;i>=0;i--){const text=texts[i].trim();if(/[<>\0]/.test(text))throw Error('只需填写中文，不要输入代码或标签');out=out.slice(0,parts[i].start)+text+out.slice(parts[i].end);}
 validateText(source,out);return out;
}
export function shouldSkipComparison(source,oldSource){
 const current=visibleText(source);
 if(!koreanSegments(source).length)return true;
 if(oldSource===undefined)return false;
 const previous=visibleText(oldSource);
 return !/\p{L}/u.test(previous)||normalize(previous)===normalize(current);
}
export function inferTextTableRemap(oldRecords,newRecords){
 const oldTables=new Set(oldRecords.map(r=>r.table)),newTables=new Set(newRecords.map(r=>r.table));
 const remap=new Map();
 if([...oldTables].every(t=>newTables.has(t))&&[...newTables].every(t=>oldTables.has(t)))return remap;
 // Only globally unique aliases may establish table correspondence. Numeric record IDs are never anchors.
 const unique=records=>{const map=new Map();for(const r of records)if(r.alias)map.set(r.alias,map.has(r.alias)?null:r);return map;};
 const oldUnique=unique(oldRecords),newUnique=unique(newRecords),forward=new Map(),reverse=new Map();
 for(const [alias,n] of newUnique){
  const o=oldUnique.get(alias);if(!o||!n)continue;
  if(!forward.has(o.table))forward.set(o.table,new Map());
  const votes=forward.get(o.table);votes.set(n.table,(votes.get(n.table)||0)+1);
  if(!reverse.has(n.table))reverse.set(n.table,new Set());reverse.get(n.table).add(o.table);
 }
 for(const [oldTable,votes] of forward){
  if(votes.size!==1||newTables.has(oldTable))continue;
  const [newTable,support]=votes.entries().next().value;
  if(support>=3&&reverse.get(newTable)?.size===1&&!oldTables.has(newTable))remap.set(newTable,oldTable);
 }
 return remap;
}
export function alignByAlias(oldRecords,newRecords,tableRemap=inferTextTableRemap(oldRecords,newRecords)){
 const dictionary=new Map(),matches=new Array(newRecords.length);
 for(let i=0;i<oldRecords.length;i++){
  const r=oldRecords[i];r.position=i;r.matched=false;if(!r.alias)continue;
  const key=r.table+':'+r.alias,previous=dictionary.get(key);
  if(!previous)dictionary.set(key,r);else if(Array.isArray(previous))previous.push(r);else dictionary.set(key,[previous,r]);
 }
 // Duplicate aliases are paired in file order; an exact source match takes precedence.
 for(let i=0;i<newRecords.length;i++){
  const n=newRecords[i];if(!n.alias)continue;const key=(tableRemap.get(n.table)??n.table)+':'+n.alias,bucket=dictionary.get(key);if(!bucket)continue;
  let r;if(Array.isArray(bucket)){const exact=bucket.findIndex(r=>r.source===n.source);r=bucket.splice(exact<0?0:exact,1)[0];if(!bucket.length)dictionary.delete(key);}else{r=bucket;dictionary.delete(key);}
  matches[i]=r;r.matched=true;
 }
 // Unnamed records are aligned only when their surrounding named anchors agree.
 for(let i=0;i<newRecords.length;i++){
  const n=newRecords[i];if(n.alias)continue;let left=i-1,right=i+1;
  while(left>=0&&!matches[left])left--;while(right<newRecords.length&&!matches[right])right++;
  if(left<0||right>=newRecords.length)continue;
  const l=matches[left],r=matches[right],table=tableRemap.get(n.table)??n.table;if(l.table!==table||r.table!==table)continue;
  const delta=l.position-left;if(delta!==r.position-right)continue;
  const candidate=oldRecords[i+delta];if(candidate&&!candidate.alias&&!candidate.matched&&candidate.table===table){matches[i]=candidate;candidate.matched=true;}
 }
 return matches;
}
export function validatePackages(donor, base) {
  if (!donor.dat || !base.dat) throw Error('供体与底板都必须是 local64.dat 文件。');
  function languages(records) {
    let chinese = 0, korean = 0;
    for (const row of records) {
      const text = visibleText(row.source);
      if (/\p{Script=Han}/u.test(text)) chinese++;
      if (/\p{Script=Hangul}/u.test(text)) korean++;
    }
    return {chinese, korean};
  }
  const source = languages(donor.records);
  const target = languages(base.records);
  if (source.chinese < Math.max(1, source.korean * 0.05)) {
    throw Error('供体中几乎没有中文，请选择上一版已汉化的 local64.dat。');
  }
  if (!target.korean || target.chinese > target.korean * 0.2) {
    throw Error('底板不是以韩文为主的官方原版，请从韩服游戏目录取原始 local64.dat。');
  }
}

export function compare(old,newer,includeUntranslated=false){
 const tableRemap=inferTextTableRemap(old.records,newer.records),matches=alignByAlias(old.records,newer.records,tableRemap);
 const matched=matches.reduce((n,r)=>n+(r?1:0),0);
 if(old.records.length>=100&&newer.records.length>=100&&!matched)throw Error('两份文件没有匹配到相同文本条目，无法把全部条目判成新增。请确认旧汉化和新韩文来自同一版本分支；文件结构可能需要重新适配。');
 const stats={total:newer.records.length,reused:0,added:0,changed:0,untranslated:0,deleted:old.records.filter(r=>!r.matched).length,kept:0,matched,tableRemap:[...tableRemap].map(([newTable,oldTable])=>({oldTable,newTable}))},rows=[],translations=new Map();
 for(let i=0;i<newer.records.length;i++){
  const n=newer.records[i],o=matches[i];if(!o&&n.alias)stats.added++;
  // Unnamed unmatched records cannot be used as a translation dictionary key.
  if ((!n.alias && !o) || !koreanSegments(n.source).length) {stats.kept++;continue;}
  if (o && !/\p{L}/u.test(visibleText(o.source))) {stats.kept++;continue;}
  if(o&&han(o.source)){stats.reused++;translations.set(n.index,o.source);continue;}
  const unchanged = o && normalize(visibleText(o.source)) === normalize(visibleText(n.source));
  if (unchanged && !includeUntranslated) {stats.kept++;continue;}
  const kind = unchanged ? 'untranslated' : o ? 'review' : 'added';
  if (unchanged) stats.untranslated++;
  else if (o) stats.changed++;
  rows.push({index:n.index,alias:n.alias,id:n.id,source:n.source,old:o?.source??'',translation:'',kind,category:n.alias.includes('.')?n.alias.split('.')[0]:'自由文本',note:o?'同 alias 的实际文字不同，且旧版没有可沿用的中文':'新版新增 alias；旧字典未找到'});
 }
 return{stats,rows,translations};
}
export function validateText(source,translated){const tokens=s=>(s.match(/<[^>]*>|\{\d+[^}]*\}|%(?:\d+\$)?[sdf]/g)||[]).sort();const a=tokens(source),b=tokens(translated);if(a.length!==b.length||a.some((x,i)=>x!==b[i]))throw Error('游戏标签或占位符与原文不一致，请保留 <arg>、<font>、%s 等内容');if(translated.includes('\0'))throw Error('译文不能包含空字符');}
