/* Monthly and yearly best 3 / worst 3. Uses the calculations in stats-shared.js; stores nothing.
   A period is 'YYYY-MM' or 'YYYY'. */
const RANKINGS={
  monthly:{selected:'',periodOf:setMonth,valid:/^\d{4}-\d{2}$/,minimum:10,unit:'月',thisUnit:'月間'},
  yearly:{selected:'',periodOf:set=>setMonth(set).slice(0,4),valid:/^\d{4}$/,minimum:30,unit:'年',thisUnit:'年間'}
};
function periodRecords(sets,period,mode='all'){
  const chosen=sets.filter(set=>inPeriod(set,period))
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
    const history=player.history.filter(entry=>inPeriod(entry,period));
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
function rankingCategories({minimum:needed,unit,thisUnit}){
  const ranked=r=>r.ranks.reduce((sum,n)=>sum+n,0);
  const enough=(r,n)=>ranked(r)>=needed?n/ranked(r):null;
  const pt=n=>fmt(n)+' pt',percent=n=>(n*100).toFixed(1)+'%',run=n=>n+'連続';
  const minimum=needed+'半荘以上の人が対象';
  const both=(title,metric,format,note='')=>({title,note,sides:[['ベスト3',metric,false,format],['ワースト3',metric,true,format]]});
  const day=key=>r=>r[key]?.date?.slice(5).replace(/^0/,'').replace('/0','/');
  return [
    both(thisUnit+'ポイント',r=>r.rounds?r.pt:null,pt),
    {title:'連続トップ・連続ラス',note:'2連続以上。同点トップ・同点ラスも数えます',sides:[['連続トップ',r=>r.topStreak>1?r.topStreak:null,false,run],['連続ラス',r=>r.lastStreak>1?r.lastStreak:null,false,run]]},
    {title:'1半荘の最高点・最低点',note:'1人につき1つの記録',sides:[['最高点',r=>r.high?.value,false,pt,day('high')],['最低点',r=>r.low?.value,true,pt,day('low')]]},
    {title:'1セットの大勝ち・大負け',note:'セット合計pt。1人につき1つの記録',sides:[['ベスト3',r=>r.bestSet?.value,false,pt,day('bestSet')],['ワースト3',r=>r.worstSet?.value,true,pt,day('worstSet')]]},
    both('収支',r=>r.rounds||r.chips?r.yen:null,pt),
    both('チップ',r=>r.rounds||r.chips?r.chips:null,n=>fmt(n)+' 枚'),
    {title:'トップ率・ラス率',note:minimum,sides:[['トップ率が高い',r=>enough(r,r.ranks[0]),false,percent],['ラス率が高い',r=>enough(r,r.lasts),false,percent]]},
    both('1半荘の平均pt',r=>r.rounds>=needed?r.pt/r.rounds:null,n=>(n>0?'+':'')+n.toFixed(1)+' pt',minimum),
    both('レーティングの変動',r=>r.rating,n=>fmt(n),(unit==='月'?'月':'年の')+'初めと比べた増減'),
    {title:'対局数',note:'',sides:[['多い順',r=>r.rounds||null,false,n=>n+'半荘']]}
  ];
}
function renderRanking(kind,sets){
  const ranking=RANKINGS[kind];
  const el=name=>$(kind+name);
  const periods=[...new Set(sets.map(ranking.periodOf))].filter(period=>ranking.valid.test(period)).sort().reverse();
  if(!periods.includes(ranking.selected))ranking.selected=periods[0]||'';
  const index=periods.indexOf(ranking.selected);
  el('Period').replaceChildren(...periods.map(period=>new Option(periodLabel(period),period)));
  el('Period').value=ranking.selected;
  el('Previous').disabled=index<0||index===periods.length-1;
  el('Next').disabled=index<=0;
  el('Previous').dataset.period=periods[index+1]||'';
  el('Next').dataset.period=periods[index-1]||'';
  const records=ranking.selected?periodRecords(sets,ranking.selected,el('Mode').value):[];
  if(!records.some(r=>r.rounds)){
    el('Results').innerHTML='<p class="hint">この条件の対局はありません。</p>';
    return;
  }
  el('Results').innerHTML=rankingCategories(ranking).map(({title,note,sides})=>
    `<section class="ranking-card"><h3>${title}</h3>${note?`<p class="hint">${note}</p>`:''}<div class="ranking-sides">${sides.map(([label,metric,ascending,format,detail],side)=>{
      const rows=podium(records,metric,ascending);
      const shown=rows.slice(0,5);
      return `<div class="ranking-side${side?' worst':''}"><h4>${label}</h4>${shown.length?'<ol>'+shown.map(({record,value,place})=>
        `<li><span class="ranking-place place-${place}">${place}</span><button type="button" data-ranking-player="${esc(record.id)}" data-name="${esc(record.name)}">${esc(record.name)}</button><b${value<0?' class="negative"':''}>${format(value)}</b>${detail?`<small>${esc(detail(record)||'')}</small>`:''}</li>`).join('')+'</ol>':'<p class="hint">該当なし</p>'}${rows.length>shown.length?`<p class="hint">同順位 ほか${rows.length-shown.length}人</p>`:''}</div>`;
    }).join('')}</div></section>`).join('');
}
function bindRanking(kind){
  const ranking=RANKINGS[kind],{unit}=ranking;
  const el=name=>$(kind+name);
  el('Panel').innerHTML=`<div class="ranking-picker"><button type="button" class="secondary" id="${kind}Previous" aria-label="前の${unit}">‹</button><select id="${kind}Period" aria-label="対象${unit}"></select><button type="button" class="secondary" id="${kind}Next" aria-label="次の${unit}">›</button><select id="${kind}Mode" aria-label="ルール"><option value="all">すべて</option><option value="normal">三麻</option><option value="north">四人三麻</option><option value="yonma">四人麻雀</option></select></div><p class="hint">対局がある${unit}を選べます。名前をタップすると、その${unit}の個人成績が開きます。</p><div id="${kind}Results"></div>`;
  el('Period').onchange=()=>{ranking.selected=el('Period').value;renderStats();};
  el('Mode').onchange=renderStats;
  for(const name of ['Previous','Next'])el(name).onclick=()=>{ranking.selected=el(name).dataset.period;renderStats();};
  el('Results').onclick=event=>{
    const button=event.target.closest('[data-ranking-player]');
    if(button)openPlayerStats(button.dataset.rankingPlayer,button.dataset.name,el('Mode').value,false,ranking.selected);
  };
}
