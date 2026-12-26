/* Monthly best 3 / worst 3. Uses the calculations in stats-shared.js; stores nothing. */
const MONTHLY_MIN_ROUNDS=10;
let monthlyMonth='';
function monthlyRecords(sets,month,mode='all'){
  const chosen=sets.filter(set=>setMonth(set)===month)
    .sort((a,b)=>(a.date||'').localeCompare(b.date||'')||Number(a.sequence||0)-Number(b.sequence||0));
  const records=new Map(aggregateStats(chosen,mode).filter(r=>r.rankingVisible).map(r=>[r.id,{...r,
    high:null,low:null,bestSet:null,worstSet:null,topRun:0,topStreak:0,lastRun:0,lastStreak:0,rating:null}]));
  for(const set of chosen){
    const results=setResults(set,mode);
    for(const result of results){
      const record=records.get(result.id);
      if(!record||!result.rounds)continue;
      const entry={value:result.pt,date:set.date};
      if(!record.bestSet||entry.value>record.bestSet.value)record.bestSet=entry;
      if(!record.worstSet||entry.value<record.worstSet.value)record.worstSet=entry;
    }
    for(const round of set.rounds){
      if(mode!=='all'&&roundRule(round.mode)!==mode)continue;
      const played=set.players.flatMap((player,i)=>{
        const score=round.scores?.[player.id];
        return score==null||score===''||score==='skip'||!Number.isInteger(Number(score))?[]:[{id:results[i].id,score:Number(score)}];
      });
      if(played.length!==roundSize(round.mode))continue;
      for(const {id,score} of played){
        const record=records.get(id);
        if(!record)continue;
        const entry={value:score,date:set.date};
        if(!record.high||score>record.high.value)record.high=entry;
        if(!record.low||score<record.low.value)record.low=entry;
        // Rounds the player sat out do not break a run. Ties share the better rank.
        const above=played.filter(other=>other.score>score).length;
        record.topRun=above===0?record.topRun+1:0;
        record.lastRun=above===played.length-1?record.lastRun+1:0;
        record.topStreak=Math.max(record.topStreak,record.topRun);
        record.lastStreak=Math.max(record.lastStreak,record.lastRun);
      }
    }
  }
  for(const player of calculateRatings(sets,mode)){
    const history=player.history.filter(entry=>setMonth(entry)===month);
    const record=records.get(player.id);
    if(record&&history.length)record.rating=Math.round(history.at(-1).rating)-Math.round(history[0].before);
  }
  return [...records.values()];
}
// Ties share a place, so more than three names can appear.
function podium(records,metric,ascending=false){
  const rows=records.map(record=>({record,value:metric(record)})).filter(row=>row.value!=null);
  rows.sort((a,b)=>(ascending?a.value-b.value:b.value-a.value)||a.record.name.localeCompare(b.record.name,'ja'));
  return rows.map(row=>({...row,place:rows.filter(other=>ascending?other.value<row.value:other.value>row.value).length+1})).filter(row=>row.place<=3);
}
function monthlyCategories(){
  const ranked=r=>r.ranks.reduce((sum,n)=>sum+n,0);
  const enough=(r,n)=>ranked(r)>=MONTHLY_MIN_ROUNDS?n/ranked(r):null;
  const pt=n=>fmt(n)+' pt',percent=n=>(n*100).toFixed(1)+'%',run=n=>n+'連続';
  const minimum=MONTHLY_MIN_ROUNDS+'半荘以上の人が対象';
  const both=(title,metric,format,note='')=>({title,note,sides:[['ベスト3',metric,false,format],['ワースト3',metric,true,format]]});
  const day=key=>r=>r[key]?.date?.slice(5).replace(/^0/,'').replace('/0','/');
  return [
    both('月間ポイント',r=>r.rounds?r.pt:null,pt),
    {title:'連続トップ・連続ラス',note:'2連続以上。同点トップ・同点ラスも数えます',sides:[['連続トップ',r=>r.topStreak>1?r.topStreak:null,false,run],['連続ラス',r=>r.lastStreak>1?r.lastStreak:null,false,run]]},
    {title:'1半荘の最高点・最低点',note:'1人につき1つの記録',sides:[['最高点',r=>r.high?.value,false,pt,day('high')],['最低点',r=>r.low?.value,true,pt,day('low')]]},
    {title:'1セットの大勝ち・大負け',note:'セット合計pt。1人につき1つの記録',sides:[['ベスト3',r=>r.bestSet?.value,false,pt,day('bestSet')],['ワースト3',r=>r.worstSet?.value,true,pt,day('worstSet')]]},
    both('収支',r=>r.rounds||r.chips?r.yen:null,pt),
    both('チップ',r=>r.rounds||r.chips?r.chips:null,n=>fmt(n)+' 枚'),
    {title:'トップ率・ラス率',note:minimum,sides:[['トップ率が高い',r=>enough(r,r.ranks[0]),false,percent],['ラス率が高い',r=>enough(r,r.lasts),false,percent]]},
    both('1半荘の平均pt',r=>r.rounds>=MONTHLY_MIN_ROUNDS?r.pt/r.rounds:null,n=>(n>0?'+':'')+n.toFixed(1)+' pt',minimum),
    both('レーティングの変動',r=>r.rating,n=>fmt(n),'月初めと比べた増減'),
    {title:'対局数',note:'',sides:[['多い順',r=>r.rounds||null,false,n=>n+'半荘']]}
  ];
}
function renderMonthlyRanking(sets){
  const months=[...new Set(sets.map(setMonth))].filter(month=>/^\d{4}-\d{2}$/.test(month)).sort().reverse();
  if(!months.includes(monthlyMonth))monthlyMonth=months[0]||'';
  const index=months.indexOf(monthlyMonth);
  $('monthlyMonth').replaceChildren(...months.map(month=>new Option(monthLabel(month),month)));
  $('monthlyMonth').value=monthlyMonth;
  $('monthlyPrevious').disabled=index<0||index===months.length-1;
  $('monthlyNext').disabled=index<=0;
  $('monthlyPrevious').dataset.month=months[index+1]||'';
  $('monthlyNext').dataset.month=months[index-1]||'';
  const mode=$('monthlyMode').value;
  const records=monthlyRecords(sets,monthlyMonth,mode);
  if(!records.some(r=>r.rounds)){
    $('monthlyResults').innerHTML='<p class="hint">この条件の対局はありません。</p>';
    return;
  }
  $('monthlyResults').innerHTML=monthlyCategories().map(({title,note,sides})=>
    `<section class="monthly-card"><h3>${title}</h3>${note?`<p class="hint">${note}</p>`:''}<div class="monthly-sides">${sides.map(([label,metric,ascending,format,detail],side)=>{
      const rows=podium(records,metric,ascending);
      const shown=rows.slice(0,5);
      return `<div class="monthly-side${side?' worst':''}"><h4>${label}</h4>${shown.length?'<ol>'+shown.map(({record,value,place})=>
        `<li><span class="monthly-place place-${place}">${place}</span><button type="button" data-monthly-player="${esc(record.id)}" data-name="${esc(record.name)}">${esc(record.name)}</button><b${value<0?' class="negative"':''}>${format(value)}</b>${detail?`<small>${esc(detail(record)||'')}</small>`:''}</li>`).join('')+'</ol>':'<p class="hint">該当なし</p>'}${rows.length>shown.length?`<p class="hint">同順位 ほか${rows.length-shown.length}人</p>`:''}</div>`;
    }).join('')}</div></section>`).join('');
}
function bindMonthlyRanking(){
  $('monthlyPanel').innerHTML=`<div class="monthly-picker"><button type="button" class="secondary" id="monthlyPrevious" aria-label="前の月">‹</button><select id="monthlyMonth" aria-label="対象月"></select><button type="button" class="secondary" id="monthlyNext" aria-label="次の月">›</button><select id="monthlyMode" aria-label="ルール"><option value="all">すべて</option><option value="normal">三麻</option><option value="north">四人三麻</option><option value="yonma">四人麻雀</option></select></div><p class="hint">対局がある月を選べます。名前をタップすると、その月の個人成績が開きます。</p><div id="monthlyResults"></div>`;
  $('monthlyMonth').onchange=()=>{monthlyMonth=$('monthlyMonth').value;renderStats();};
  $('monthlyMode').onchange=renderStats;
  for(const id of ['monthlyPrevious','monthlyNext'])$(id).onclick=()=>{monthlyMonth=$(id).dataset.month;renderStats();};
  $('monthlyResults').onclick=event=>{
    const button=event.target.closest('[data-monthly-player]');
    if(button)openPlayerStats(button.dataset.monthlyPlayer,button.dataset.name,$('monthlyMode').value,false,monthlyMonth);
  };
}
