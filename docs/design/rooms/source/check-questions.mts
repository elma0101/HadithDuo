// Counts the questions and looks for ambiguous ones. Not app code. Run: npx tsx docs/design/rooms/source/check-questions.mts
import { listHadiths, getHadithCards } from '../../../../src/content/registry';
import { normalizeArabicForTyping as N, splitDisplayWords as W } from '../../../../src/logic/arabicText';
import { threadStart } from '../../../../src/logic/puzzleText';
const H=listHadiths(); const C=H.map(h=>({h,c:getHadithCards(h.id)}));
const count=(n:number)=>{let s=0,g=0,o=0;for(const {c} of C.slice(0,n))for(const k of c){if(k.spotBridge)s++;if(k.fillBlank)g++;if(k.wordOrder)o++}return {hadiths:n,cards:C.slice(0,n).flatMap(x=>x.c).length,next:s,gap:g,order:o}};
console.table([3,4,5,10,42].map(count));
console.log(C.slice(0,3).map(x=>x.h.order+' '+x.h.title+' '+x.c.length+' cards'));
// 1. The same prompt with different right answers inside the 42 hadiths
const text=C.map(x=>({o:x.h.order,w:W(x.h.text).map(N).filter(Boolean)}));
const conts=(p:string[])=>{const r=new Map<string,string[]>();for(const t of text)for(let i=0;i+p.length<t.w.length;i++)if(p.every((x,k)=>t.w[i+k]===x)){const nx=t.w.slice(i+p.length,i+p.length+2).join(' ');r.set(nx,[...(r.get(nx)??[]),'#'+t.o])}return r};
let amb=0,ambSame=0,total=0,optAlso=0,rep=0;const ex:any[]=[];
for(const {h,c} of C)for(const k of c){const b:any=k.spotBridge;if(!b)continue;total++;const p=W(threadStart(b.anchorClause??b.prompt??'')).map(N).filter(Boolean);const r=conts(p);if(r.size>1){amb++;const own=[...r.values()].filter(v=>v.includes('#'+h.order)).length;if(own>1)ambSame++;ex.push([h.order,p.join(' '),[...r.entries()].map(([a,v])=>a+' '+v.join(',')).slice(0,4)])}}
let dupO=0,nO=0,shortest=99;for(const {c} of C)for(const k of c){const o:any=k.wordOrder;if(!o)continue;nO++;const g=o.correctTokens.map(N);if(new Set(g).size!==g.length)dupO++}
console.log({orderQuestions:nO,withTwoEqualPieces:dupO});
// gap: another option also exists at that place?
let gapAmb=0,nG=0;for(const {h,c} of C)for(const k of c){const f:any=k.fillBlank;if(!f)continue;nG++;const b=W(f.beforeBlank).map(N).filter(Boolean).slice(-3);for(const op of f.options){if(N(op)===N(f.correctAnswer))continue;const r=conts(b);if([...r.keys()].some(x=>x.split(' ')[0]===N(op)))gapAmb++}}
console.log({gapQuestions:nG,wrongOptionAlsoRightElsewhere:gapAmb});
// right alternatives inside the SAME hadith (the title cannot help)
let bad:any[]=[];for(const {h,c} of C){const w=W(h.text).map(N).filter(Boolean);for(const k of c){const f:any=k.fillBlank;if(!f)continue;const b=W(f.beforeBlank).map(N).filter(Boolean).slice(-2),a=W(f.afterBlank).map(N).filter(Boolean).slice(0,1);for(const op of f.options){const n=N(op);if(n===N(f.correctAnswer))continue;for(let i=b.length;i<w.length;i++)if(w[i]===n&&b.every((x,j)=>w[i-b.length+j]===x)&&(a.length===0||w[i+1]===a[0]))bad.push([h.order,k.id,op])}}}
console.log('gap: a wrong option fits the same place of the same hadith:',bad.length);
const seen=new Map<string,number>();for(const {c} of C)for(const k of c){const s=(k.wordOrder as any)?.correctTokens.length;seen.set(String(s),(seen.get(String(s))??0)+1)}console.log('pieces to order',Object.fromEntries(seen));
let two=0;for(const {h,c} of C)for(const k of c){const o:any=k.wordOrder;if(!o)continue;const t=o.correctTokens.map(N);for(let i=0;i<t.length;i++)for(let j=i+1;j<t.length;j++)if(t[i]===t[j])two++}console.log('equal pieces',two);
const L=(s:string)=>W(s).length;const words=C.flatMap(x=>x.c.map(k=>L(k.text)));console.log('words in a passage: max',Math.max(...words),'avg',(words.reduce((a,b)=>a+b)/words.length).toFixed(1));
const long=C.flatMap(x=>x.c.flatMap(k=>k.spotBridge?k.spotBridge.options.map(o=>L(o)):[]));console.log('option words max',Math.max(...long));
