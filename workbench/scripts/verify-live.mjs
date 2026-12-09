// Credentials arrive on stdin only; never pass them in shell arguments or save them.
import {translate,validateInput} from '../server/ai.js';
import assert from 'node:assert/strict';
let raw='';for await(const chunk of process.stdin)raw+=chunk;
const input=JSON.parse(raw);
const items=validateInput({items:input.checkPolicy?[
 {index:1,alias:'Item.Academia_Weapon_01',segments:['아카데미아 환영기공패']},
 {index:2,alias:'Item.New_Weapon_Box_01',segments:['봉인된 신규 환영무기 상자']},
 {index:3,alias:'Item.Costume_Cherry_01',segments:['체리팝']}
]:[{index:1,alias:'New.Update.Outfit',segments:['새로운 의상']},{index:2,alias:'New.Update.Reward',segments:['보상']}]});
let result;
if(input.siteUrl){
 const response=await fetch(input.siteUrl+'/api/ai/translate',{method:'POST',headers:{'Content-Type':'application/json','OAI-Sites-Authorization':'Bearer '+input.bearer},body:JSON.stringify({items}),signal:AbortSignal.timeout(135000)});
 result=await response.json();if(!response.ok)throw Error('Hosted translation failed ('+response.status+'): '+(result.error||'Unknown error'));
}else result=await translate(items,input.key);
if(input.checkPolicy){
 assert.equal(result.items.find(item=>item.index===1).suggestions[0],'阿卡德米亞幻影彩綾');
 assert.ok(result.items.find(item=>item.index===2).suggestions[0].includes('幻影武器'));
 assert.match(result.items.find(item=>item.index===3).explanation,/暫定/);
 assert.equal(result.policyVersion,'bns-hant-2026-11-25-v1.1');
}
console.log(JSON.stringify({ok:true,...result}));
