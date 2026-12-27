const assert=require('node:assert/strict');const fs=require('node:fs');const vm=require('node:vm');
const {webcrypto}=require('node:crypto');const {IDBFactory}=require('fake-indexeddb');
const code=fs.readFileSync('data-safety.js','utf8');
function start(indexedDB=new IDBFactory()){
 const context=vm.createContext({indexedDB,crypto:webcrypto,TextEncoder,Date,localStorage:{getItem:()=>null}});
 context.window=context;vm.runInContext(code,context);return {s:context.TakechartSafety,indexedDB};
}
const DAY=86400000,now=Date.now(),ago=days=>new Date(now-days*DAY).toISOString();
const history=n=>({history:Array.from({length:n},(_,i)=>({i}))});
const ids=async s=>new Set((await s.all()).map(r=>r.id));
const tests=[];const test=(n,f)=>tests.push([n,f]);
test('増えたコピーを整理し、同期の基準・送信記録・旧版のコピーには触らない',async()=>{
 const {s}=start();await s.ready;await s.tidy();
 await s.put({id:'baseline:o',data:history(9),revision:'r'});await s.put({id:'attempt:o',data:history(9),revision:'r'});
 for(let d=0;d<100;d++)for(let n=0;n<4;n++)await s.put({id:`c${d}-${n}`,kind:n%2?'public-before-write':'device-before-write',savedAt:ago(d+n/10),data:n%2?{results:[]}:{data:history(100-d)}});
 await s.tidy();const left=await ids(s);
 for(const id of ['baseline:o','attempt:o'])assert(left.has(id));
 assert([...left].some(id=>id.startsWith('before-redesign:')));
 for(let d=0;d<7;d++)for(let n=0;n<4;n++)assert(left.has(`c${d}-${n}`),`recent c${d}-${n}`);
 for(let d=0;d<28;d++)assert([0,2].some(n=>left.has(`c${d}-${n}`)),`day ${d}`);
 assert(!left.has('c50-1'));assert(left.size<70&&left.size>45,String(left.size));
 await s.tidy();assert.deepEqual(await ids(s),left);
});
test('競合・復元前など特別なコピーと、セット数が最多のコピーを残す',async()=>{
 const {s}=start();await s.ready;await s.tidy();
 await s.put({id:'conflict',kind:'device-conflict',savedAt:ago(200),data:history(3)});
 await s.put({id:'most',kind:'cloud',savedAt:ago(45.5),data:history(500)});
 await s.put({id:'plain',kind:'cloud',savedAt:ago(45.6),data:history(3)});
 for(let i=0;i<60;i++)await s.put({id:'n'+i,kind:'cloud',savedAt:ago(i/2),data:history(10)});
 await s.put({id:'later',kind:'cloud',savedAt:ago(45.4),data:history(3)});
 await s.tidy();const left=await ids(s);assert(left.has('conflict'));assert(left.has('most'));assert(!left.has('plain'));
});
test('同じ内容の古いコピーを使い直したら、最新として残す',async()=>{
 const {s,indexedDB}=start();await s.ready;
 const first=await s.checkpoint('cloud',history(5));await s.tidy();
 await s.put({...first,savedAt:ago(40)});const again=start(indexedDB);await again.s.ready;
 for(let i=0;i<40;i++)await again.s.put({id:'n'+i,kind:'cloud',savedAt:ago(i/100+.01),data:history(6)});
 await again.s.checkpoint('cloud',history(5));await again.s.tidy();assert((await ids(again.s)).has(first.id));
});
test('整理に失敗してもコピーの作成は成功し、何も消えない',async()=>{
 const {s}=start();await s.ready;await s.tidy();for(let i=0;i<50;i++)await s.put({id:'n'+i,kind:'cloud',savedAt:ago(i/100),data:history(6)});
 const {IDBObjectStore}=require('fake-indexeddb');const original=IDBObjectStore.prototype.delete;
 IDBObjectStore.prototype.delete=()=>{throw Error('blocked')};
 try{const r=await s.checkpoint('cloud',history(7));await s.tidy();const left=await ids(s);assert(left.has(r.id));assert(left.has('n49'));}finally{IDBObjectStore.prototype.delete=original;}
});
test('容量がいっぱいなら一度整理して保存し直す',async()=>{
 const {s}=start();await s.ready;await s.tidy();for(let i=0;i<50;i++)await s.put({id:'n'+i,kind:'cloud',savedAt:ago(i/100),data:history(6)});
 const {IDBObjectStore}=require('fake-indexeddb');const original=IDBObjectStore.prototype.put;let failed=0;
 IDBObjectStore.prototype.put=function(v){if(v.kind==='device-before-write'&&!failed++)throw Object.assign(Error('full'),{name:'QuotaExceededError'});return original.call(this,v)};
 try{const r=await s.checkpoint('device-before-write',history(8));assert.equal(failed,2);const left=await ids(s);assert(left.has(r.id));assert(!left.has('n49'));}finally{IDBObjectStore.prototype.put=original;}
});
(async()=>{for(const [n,f]of tests){try{await f();console.log('PASS '+n)}catch(e){console.error('FAIL '+n);console.error(e);process.exitCode=1}}})();
