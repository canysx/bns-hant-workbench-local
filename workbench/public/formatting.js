// Presets found in the supplied, working game localization package.
export const gameStyles = [
 ['00008130.UI.Normal_14','正文 · 14','#f1f4f6',14],
 ['00008130.UI.Label_LightYellow_14','黄色 · 14','#ffe38a',14],
 ['00008130.UI.Label_PaleBlue_14','浅蓝 · 14','#9dddf8',14],
 ['00008130.UI.Label_Green03_14','绿色 · 14','#8edf9c',14],
 ['00008130.UI.Label_Red02_12','红色 · 12','#ff8888',12],
 ['00008130.UI.Normal_18','正文 · 18','#f1f4f6',18],
 ['00008130.UI.Normal_20','正文 · 20','#f1f4f6',20],
 ['00008130.UI.LoadingTip_Special','特殊高亮','#ffdc65',14]
];
export function wrapGameStyle(text,start,end,name){
 if(!gameStyles.some(s=>s[0]===name))throw Error('请选择游戏字体样式');
 if(start===end)throw Error('请先在译文中选中要设置样式的文字');
 const selected=text.slice(start,end);
 if(/[<>]/.test(selected)||text.lastIndexOf('<',start-1)>text.lastIndexOf('>',start-1)||text.lastIndexOf('<',end-1)>text.lastIndexOf('>',end-1))throw Error('请只选择文字，不要跨越游戏标签');
 const opening=`<font name="${name}">`;
 return {text:text.slice(0,start)+opening+selected+'</font>'+text.slice(end),start:start+opening.length,end:start+opening.length+selected.length};
}
export function validateFormattedText(source,text){
 if(typeof text!=='string'||text.includes('\0'))throw Error('译文不能包含空字符');
 const fonts=s=>s.match(/<\/?font\b[^>]*>/gi)||[];
 const original=fonts(source),changed=fonts(text);
 if(JSON.stringify(original)!==JSON.stringify(changed)){
  const inherited=new Set(original);let depth=0;
  for(const token of changed){
   if(/^<\/font\s*>$/i.test(token)){if(--depth<0)throw Error('字体标签未配对');continue;}
   const match=token.match(/^<font name="([\w.]+)">$/);
   if(!inherited.has(token)&&(!match||!gameStyles.some(s=>s[0]===match[1])))throw Error('请使用工具栏提供的游戏字体样式');
   depth++;
  }
  if(depth)throw Error('字体标签未配对');
 }
 const tokens=s=>(s.replace(/<\/?font\b[^>]*>/gi,'').match(/<[^>]*>|\{\d+[^}]*\}|%(?:\d+\$)?[sdf]/g)||[]).sort();
 const a=tokens(source),b=tokens(text);
 if(a.length!==b.length||a.some((v,i)=>v!==b[i]))throw Error('游戏标签或占位符与原文不一致，请保留 <arg>、%s 等内容');
}
