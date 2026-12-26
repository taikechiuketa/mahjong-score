const assert=require('node:assert/strict');
const fs=require('node:fs');const vm=require('node:vm');
const context=vm.createContext({master:[],console});
vm.runInContext("const value=v=>v===''||v==='skip'?0:Number(v)||0;",context);
for(const file of ['stats-shared.js','period-ranking.js'])vm.runInContext(fs.readFileSync(file,'utf8'),context);
const people=['a','b','c','d'].map(id=>({id,masterId:id,name:id.toUpperCase(),chips:0}));
const round=(a,b,c,d='skip',mode='normal')=>({mode,scores:{a,b,c,d}});
const set=(date,sequence,rounds,chips=[0,0,0,0])=>({date,sequence,rate:100,chipRate:50,players:people.map((p,i)=>({...p,chips:chips[i]})),rounds});
// Stored out of order on purpose: December's two sets must be read as sequence 1, then 2.
const sets=[
 set('2026/12/05',2,[round(40,-10,-30),round('skip',20,-50,30),round(5,-5,'')],[3,-3,0,0]),
 set('2026/11/30',1,[round(90,-40,-50)]),
 set('2026/12/05',1,[round(10,0,-10),round(20,20,-40)]),
 set('2026/12/20',1,[round(-60,30,10,20,'yonma')])
];
const run=(month,mode='all')=>Object.fromEntries(vm.runInContext('periodRecords',context)(sets,month,mode).map(r=>[r.name,r]));
const dec=run('2026-12');
assert.deepEqual(['A','B','C','D'].map(n=>dec[n].pt),[15,55,-120,50]);
assert.deepEqual(['A','B','C','D'].map(n=>dec[n].yen),[1650,5350,-12000,5000]);
// A: top, tied top, top, (sat out), incomplete round ignored, then last. November's win is not carried over.
assert.equal(dec.A.topStreak,3);assert.equal(dec.A.lastStreak,1);
assert.equal(dec.C.lastStreak,4);assert.equal(dec.B.topStreak,1);assert.equal(dec.D.topStreak,1);
assert.equal(dec.A.high.value,40);assert.equal(dec.A.low.value,-60);assert.equal(dec.A.low.date,'2026/12/20');
assert.equal(dec.C.low.value,-50);
assert.equal(dec.A.bestSet.value,45);assert.equal(dec.C.worstSet.value,-80);
console.log('PASS 月間ポイント・収支・連続トップ・連続ラス・最高点・最低点・セット記録');
const yonma=run('2026-12','yonma');assert.equal(yonma.A.pt,-60);assert.equal(yonma.A.topStreak,0);
assert.equal(run('2026-11').A.high.value,90);assert.equal(run('2026-11').D.rounds,0);
assert.equal(Object.keys(run('2026-10')).length,0);
console.log('PASS 月・種目の切り替え');
const ratings=vm.runInContext('calculateRatings',context);
const before=ratings(sets.filter(s=>s.date<'2026/12'),'all').find(r=>r.id==='a').rating,after=ratings(sets,'all').find(r=>r.id==='a').rating;
assert.equal(dec.A.rating,Math.round(after)-Math.round(before));
console.log('PASS 月初めからのレーティング変動');
const year=run('2026');
assert.equal(year.A.pt,105);assert.equal(year.A.topStreak,4);assert.equal(year.A.high.date,'2026/11/30');
assert.equal(year.A.rating,Math.round(after)-1500);assert.equal(run('2025').A,undefined);
sets.push(set('2027/01/02',1,[round(70,-30,-40)]));
assert.equal(run('2026').A.pt,105);assert.equal(run('2027').A.pt,70);assert.equal(run('2027').A.topStreak,1);
console.log('PASS 年間：月をまたぐ連続記録・年をまたがない集計・年初めからの変動');
sets.pop();
const podium=vm.runInContext('podium',context),rec=[5,9,7,7,null,1].map((v,i)=>({name:'P'+i,v}));
const names=(asc)=>podium(rec,r=>r.v,asc).map(r=>r.place+r.record.name).join();
assert.equal(names(false),'1P1,2P2,2P3');assert.equal(names(true),'1P5,2P0,3P2,3P3');
context.master.push({id:'c',name:'C',rankingVisible:false});assert(!run('2026-12').C);
console.log('PASS 同順位・ワースト順・ランキング非表示の人を除外');
