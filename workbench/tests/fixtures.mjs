import {concat,num,utf16,writeDat,openFile,validatePackages,compare} from '../public/bns.js';
import {zlibSync} from '../public/vendor/fflate.js';
import assert from 'node:assert/strict';
export function fixtureDat(rows){
 const fields=rows.map(([alias,source],index)=>{
  const field=new Uint8Array(36),view=new DataView(field.buffer);
  view.setUint32(4,36,true);view.setBigUint64(8,BigInt(index+1),true);
  view.setUint32(24,(source.length+1)*2,true);view.setUint32(28,(alias.length+1)*2,true);
  return concat([field,utf16(alias+'\0'+source+'\0')]);
 });
 const payload=concat(fields),packed=zlibSync(payload);let offset=0;
 const offsets=fields.map(field=>{const n=num(offset,2);offset+=field.length;return n;});
 const ids=concat([num(1,8),num(rows.length,8)]);
 const group=concat([ids,num(packed.length,2),packed,num(payload.length,2),num(fields.length),...offsets]);
 const body=concat([Uint8Array.of(1),num(1),num(0,2),group]);
 const prefix=concat([new TextEncoder().encode('TADBOSLB'),num(1),new Uint8Array(13),num(1,8),num(0,8),num(0,8),num(0,8),new Uint8Array(62)]);
 const bin=concat([prefix,Uint8Array.of(1,1,0,0,0,0,0),num(body.length),body]);new DataView(bin.buffer).setBigUint64(17,BigInt(bin.length),true);
 const header=concat([new TextEncoder().encode('UOSEDALB'),num(2),new Uint8Array(5),num(0,8),num(1,8),Uint8Array.of(0,0),new Uint8Array(62)]);
 return writeDat({header,width:8,enc:0,comp:0,entries:[{path:'localfile64.bin',flags:new Uint8Array(4),padding:new Uint8Array(60),un:0,sh:0,raw:new Uint8Array()}]},new Map([['localfile64.bin',bin]]));
}
export const donor=fixtureDat([['UI.Welcome','歡迎']]);
export const base=fixtureDat([['UI.Welcome','환영합니다'],['New.Update.Outfit','새로운 의상'],['New.Update.Reward','<font name="00008130.UI.Normal_14">보상</font><arg p="1"/>']]);
const old=openFile(donor,'donor.dat'),fresh=openFile(base,'base.dat');validatePackages(old,fresh);
assert.deepEqual(compare(old,fresh).rows.map(row=>row.index),[1,2]);
if(process.argv[2]){
 const {mkdir,writeFile}=await import('node:fs/promises');
 await mkdir(process.argv[2],{recursive:true});
 await writeFile(process.argv[2]+'/donor.dat',donor);await writeFile(process.argv[2]+'/base.dat',base);
 console.log('Created two valid DAT fixtures with previously unseen aliases and protected game tags.');
}
