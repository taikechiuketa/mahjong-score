/* Statistics shared by index.html (recording) and results.html (public).
   Each page provides $, esc, value, fmt, master, savedSets() and renderStats(). */
let ratingPlayerId;
let selectedPlayerId;
let playerStatsAllTime=false;
let playerStatsRange='';
let playerStatsMode='all';
function setMonth(set){return String(set.date||'').replaceAll('/','-').slice(0,7)}
// A period is 'YYYY-MM' or 'YYYY'.
function inPeriod(set,period){return setMonth(set).startsWith(period)}
function periodLabel(period){return period.length===4?period+'年':period.replace('-','年')+'月'}
function roundRule(mode){return mode==='north'||mode==='yonma'?mode:'normal'}
function roundSize(mode){return roundRule(mode)==='normal'?3:4}
function roundLabel(mode){return {normal:'三麻',north:'四人三麻',yonma:'四人麻雀'}[roundRule(mode)]}
function rankingVisible(player){
  const entry=master.find(m=>m.id===player.masterId)||master.find(m=>m.name===player.name);
  return (entry?.rankingVisible??player.rankingVisible)!==false;
}
function setResults(set,mode='all'){
  const results=set.players.map(p=>({
    id:p.masterId||master.find(m=>m.name===p.name)?.id||'name:'+p.name,name:master.find(m=>m.id===p.masterId)?.name||p.name,
    rankingVisible:rankingVisible(p),pt:0,chips:value(p.chips),rounds:0,ranks:[0,0,0,0],lasts:0
  }));
  for(const round of set.rounds){
    const rule=roundRule(round.mode);
    if(mode!=='all'&&mode!==rule)continue;
    const played=[];
    set.players.forEach((p,i)=>{
      const score=round.scores?.[p.id];
      if(score==null||score===''||score==='skip'||!Number.isInteger(Number(score)))return;
      const result=results[i];
      result.pt+=Number(score);
      result.rounds++;
      played.push({result,score:Number(score)});
    });
    if(played.length!==(roundSize(round.mode)))continue;
    for(const player of played){
      const rank=played.filter(other=>other.score>player.score).length;
      player.result.ranks[rank]++;
      if(rank===played.length-1)player.result.lasts++;
    }
  }
  return results.map(r=>({...r,yen:r.pt*Number(set.rate||0)+r.chips*Number(set.chipRate||0)}));
}
function todayMonth(){
  return new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit'}).format(new Date());
}
function statsDateFilter(prefix='stats'){
  const period=$(prefix+'Period').value;
  $(prefix+'Range').hidden=period!=='range';
  const monthly=period==='monthly';
  $(prefix+'MonthLabel').hidden=!monthly;
  const picker=$(prefix+'Month');
  if(monthly){
    const selected=picker.value;
    const months=[...new Set([todayMonth(),...savedSets().map(set=>set.date?.replaceAll('/','-').slice(0,7))])]
      .filter(month=>/^\d{4}-\d{2}$/.test(month)).sort().reverse();
    picker.replaceChildren(...months.map(month=>new Option(month.replace('-', '年')+'月',month)));
    picker.value=months.includes(selected)?selected:todayMonth();
  }
  const from=$(prefix+'From').value;
  const to=$(prefix+'To').value;
  const now=new Date();
  const month=period==='previous'?new Date(now.getFullYear(),now.getMonth()-1,1):now;
  const datePrefix=period==='year'?String(now.getFullYear()):month.getFullYear()+'/'+String(month.getMonth()+1).padStart(2,'0');
  return set=>{
    if(period==='all')return true;
    if(monthly)return set.date?.replaceAll('/','-').slice(0,7)===picker.value;
    if(period!=='range')return set.date?.startsWith(datePrefix);
    const day=set.date?.replaceAll('/','-');
    return Boolean(day&&(!from||day>=from)&&(!to||day<=to));
  };
}
function aggregateStats(sets,mode='all'){
  const stats=new Map();
  for(const set of sets){
    const rules=new Set(set.rounds.filter(r=>Object.values(r.scores||{}).some(v=>v!=null&&v!==''&&v!=='skip')).map(r=>roundRule(r.mode)));
    const chips=mode==='all'||(rules.size===1&&rules.has(mode));
    for(const r of setResults(set,mode)){
      if(mode!=='all'&&!r.rounds&&!(chips&&r.chips))continue;
      const a=stats.get(r.id)||{id:r.id,name:r.name,pt:0,chips:0,rounds:0,yen:0,sets:0,lasts:0,ranks:[0,0,0,0]};
      a.name=r.name;
      a.rankingVisible=r.rankingVisible;
      a.pt+=r.pt;
      a.chips+=chips?r.chips:0;
      a.rounds+=r.rounds;
      a.yen+=chips?r.yen:r.pt*Number(set.rate||0);
      a.lasts+=r.lasts;
      a.sets++;
      r.ranks.forEach((count,i)=>a.ranks[i]+=count);
      stats.set(r.id,a);
    }
  }
  return [...stats.values()].sort((a,b)=>b.pt-a.pt);
}
function sortedTable(id,headings,rows,values){
  const order=tableSort[id];
  if(order.column>=headings.length){order.column=1;order.direction=-1}
  const column=order.column;
  rows.sort((a,b)=>{
    const left=values(a)[column],right=values(b)[column];
    if(left==null||right==null)return Number(left==null)-Number(right==null);
    const comparison=typeof left==='string'?left.localeCompare(right,'ja'):left-right;
    return order.direction*comparison;
  });
  return '<thead><tr>'+headings.map((label,i)=>{
    const active=i===column;
    const direction=order.direction===1?'ascending':'descending';
    return `<th scope="col"${active?' aria-sort="'+direction+'"':''}><button type="button" class="sort-heading" data-sort-column="${i}">${label} <span aria-hidden="true">${active?(order.direction===1?'▲':'▼'):'↕'}</span></button></th>`;
  }).join('')+'</tr></thead>';
}
function bindTableSort(id){
  $(id).tHead.onclick=event=>{
    const button=event.target.closest('[data-sort-column]');
    if(!button)return;
    const column=Number(button.dataset.sortColumn);
    const order=tableSort[id];
    order.direction=order.column===column?-order.direction:column===0?1:-1;
    order.column=column;
    renderStats();
    $(id).tHead.querySelector('[data-sort-column="'+column+'"]').focus({preventScroll:true});
  };
}
function statsPeriodLabel(prefix='stats'){
  const period=$(prefix+'Period');
  const range=period.value==='monthly'?'（'+$(prefix+'Month').selectedOptions[0]?.textContent+'）':period.value==='range'?`（${$(prefix+'From').value||'指定なし'} ～ ${$(prefix+'To').value||'指定なし'}）`:'';
  return period.selectedOptions[0].textContent+range;
}
function renderSetBreakdown(set){
  return TakechartSetView.render(set,{nameOf:p=>master.find(m=>m.id===p.masterId)?.name||p.name});
}
function setShareLink(set,entries){
  if(!set.date)return '';
  const key=String(set.sequence||1);
  if(entries.filter(entry=>entry.set.date===set.date&&String(entry.set.sequence||1)===key).length!==1)return '';
  const params=new URLSearchParams({date:set.date,set:key});
  return `<a class="history-share" href="./results.html?${esc(params.toString())}" aria-label="セット共有ページを開く"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M10 13a5 5 0 0 0 7 .5l4-4a5 5 0 0 0-7-7l-2 2m2 6a5 5 0 0 0-7-.5l-4 4a5 5 0 0 0 7 7l2-2"/></svg>共有ページ</a>`;
}
function calculateRatings(sets,mode){
  const players=new Map();
  const ordered=[...sets].sort((a,b)=>(a.date||'').localeCompare(b.date||'')||Number(a.sequence||0)-Number(b.sequence||0));
  for(const set of ordered){
    for(const round of set.rounds){
      const rule=roundRule(round.mode);
      if(mode!=='all'&&rule!==mode)continue;
      const required=roundSize(rule);
      const played=[];
      for(const player of set.players){
        const score=round.scores?.[player.id];
        if(score==null||score===''||score==='skip'||!Number.isInteger(Number(score)))continue;
        const match=master.find(m=>m.id===player.masterId)||master.find(m=>m.name===player.name);
        played.push({id:player.masterId||match?.id||'name:'+player.name,name:match?.name||player.name,score:Number(score),rankingVisible:rankingVisible(player)});
      }
      if(played.length!==required||new Set(played.map(p=>p.id)).size!==required||played.reduce((sum,p)=>sum+p.score,0)!==0)continue;
      const table=played.map(p=>({...p,before:players.get(p.id)?.rating??1500}));
      for(const player of table){
        let change=0;
        for(const opponent of table){
          if(opponent.id===player.id)continue;
          const actual=player.score===opponent.score?0.5:Number(player.score>opponent.score);
          const expected=1/(1+10**((opponent.before-player.before)/400));
          change+=24*(actual-expected)/(required-1);
        }
        const entry=players.get(player.id)||{id:player.id,history:[]};
        entry.name=player.name;
        entry.rankingVisible=player.rankingVisible;
        entry.rating=player.before+change;
        entry.change=Math.round(entry.rating)-Math.round(player.before);
        entry.history.push({date:set.date,rating:entry.rating,before:player.before});
        players.set(player.id,entry);
      }
    }
  }
  return [...players.values()].sort((a,b)=>b.rating-a.rating);
}
function renderRatings(sets,matches){
  $('ratingTrendPeriodContext').textContent=statsPeriodLabel('ratingTrend');
  const ratings=calculateRatings(sets,$('ratingMode').value);
  const rows=ratings.filter(p=>p.rankingVisible);
  $('ratingTable').innerHTML=sortedTable('ratingTable',['プレイヤー','現在R','対象半荘','直近'],rows,p=>[p.name,p.rating,p.history.length,p.change])+'<tbody>'+rows.map(p=>
    `<tr><td><button type="button" class="player-stats-link" data-rating-player="${esc(p.id)}">${esc(p.name)}<span aria-hidden="true">›</span></button></td><td><b>${Math.round(p.rating)}</b>${p.history.length<20?' <small>暫定</small>':''}</td><td>${p.history.length}</td><td>${fmt(p.change)}</td></tr>`).join('')+'</tbody>';
  bindTableSort('ratingTable');
  const player=rows.find(p=>p.id===ratingPlayerId);
  const points=player?.history.filter(matches)||[];
  const panel=$('ratingTrend');
  panel.textContent='';
  if(!rows.length){panel.textContent='対象の半荘はまだありません。';return}
  if(!player){panel.textContent='プレイヤー名を選ぶとR推移を表示します。';return;}
  if(!points.length){panel.textContent='選択期間に対象の半荘がありません。';return}
  const values=[points[0].before,...points.map(p=>p.rating)];
  const min=values.reduce((a,b)=>Math.min(a,b));
  const max=values.reduce((a,b)=>Math.max(a,b));
  const path=values.map((v,i)=>`${38+i*274/(values.length-1)},${max===min?56:100-(v-min)*88/(max-min)}`).join(' ');
  panel.innerHTML=`<figure class="player-trend"><figcaption>${esc(player.name)}のR推移　${Math.round(values[0])} → ${Math.round(values.at(-1))}</figcaption><svg viewBox="0 0 324 124" role="img" aria-label="選択期間のレーティング推移"><text x="2" y="${max===min?60:15}" font-size="10">${Math.round(max)}</text>${max!==min?`<text x="2" y="104" font-size="10">${Math.round(min)}</text>`:''}<polyline points="${path}" fill="none" stroke="#c60027" stroke-width="2.5"/><text x="38" y="118" font-size="9">${esc(points[0].date)}</text>${points.length>1?`<text x="312" y="118" text-anchor="end" font-size="9">${esc(points.at(-1).date)}</text>`:''}</svg></figure>`;
}
function selectStatsView(view){
  for(const [name,panel,button] of [['totals','totalsPanel','showTotals'],['rating','ratingPanel','showRating'],['monthly','monthlyPanel','showMonthly'],['yearly','yearlyPanel','showYearly']]){
    const active=name===view;
    $(panel).hidden=!active;
    $(button).classList.toggle('active',active);
    $(button).setAttribute('aria-pressed',String(active));
  }
  $('statsNote').hidden=view!=='totals';
  renderStats();
}
function renderPlayerTrends(sets){
  const series=[['ポイント','pt'],['チップ','枚'],['収支','pt']];
  const totals=[0,0,0];
  const points=[];
  for(const set of sets){
    const result=setResults(set).find(player=>player.id===selectedPlayerId);
    if(!result||(result.rounds===0&&result.chips===0))continue;
    [result.pt,result.chips,result.yen].forEach((n,i)=>totals[i]+=n);
    points.push({date:set.date||'日付不明',values:[...totals]});
  }
  $('playerRankHint').hidden=true;
  $('playerStatsIncomplete').hidden=true;
  $('playerStatsChipsNote').hidden=true;
  if(!points.length){
    $('playerStatsResults').textContent='この期間の対局データはありません。';
    return;
  }
  $('playerStatsResults').innerHTML='<p class="hint">全ルールのセットごとの累計。選択期間の開始時点を0として表示します。</p>'+series.map(([label,unit],i)=>{
    const values=[0,...points.map(point=>point.values[i])];
    const min=values.reduce((a,b)=>Math.min(a,b),0);
    const max=values.reduce((a,b)=>Math.max(a,b),0);
    const x=index=>54+index*254/(values.length-1);
    const y=value=>max===min?51:92-(value-min)*80/(max-min);
    const path=values.map((value,index)=>`${x(index)},${y(value)}`).join(' ');
    const last=values.at(-1);
    const ticks=max===min?[0]:[max,min];
    return `<figure class="player-trend"><figcaption>${label}　${fmt(last)} ${unit}</figcaption>
      <svg viewBox="0 0 324 116" role="img" aria-label="${label}の累計推移">
      <line x1="54" x2="308" y1="${y(0)}" y2="${y(0)}" stroke="#b4b4ba" stroke-dasharray="3 3"/>
      ${ticks.map(value=>`<text x="49" y="${y(value)+3}" text-anchor="end" font-size="9" fill="#555861">${fmt(value)}</text>`).join('')}
      <polyline points="${path}" fill="none" stroke="#c60027" stroke-width="2.5" stroke-linejoin="round"/>
      <circle cx="${x(values.length-1)}" cy="${y(last)}" r="3" fill="#c60027"/>
      <text x="54" y="110" font-size="9" fill="#555861">${esc(points[0].date)}</text>
      ${points.length>1?`<text x="308" y="110" text-anchor="end" font-size="9" fill="#555861">${esc(points.at(-1).date)}</text>`:''}
      </svg></figure>`;
  }).join('');
}
function opponentStats(sets,mode,playerId){
  const opponents=new Map();
  for(const set of sets){
    const identities=setResults(set,mode);
    if(!identities.some(p=>p.id===playerId))continue;
    for(const round of set.rounds){
      const rule=roundRule(round.mode);
      if(mode!=='all'&&mode!==rule)continue;
      const played=set.players.flatMap((p,i)=>{
        const score=round.scores?.[p.id];
        if(score==null||score===''||score==='skip'||!Number.isInteger(Number(score)))return [];
        return [{...identities[i],score:Number(score)}];
      });
      if(played.length!==roundSize(rule)||new Set(played.map(p=>p.id)).size!==played.length)continue;
      const player=played.find(p=>p.id===playerId);
      if(!player)continue;
      for(const other of played){
        if(other.id===playerId||!other.rankingVisible)continue;
        const row=opponents.get(other.id)||{name:other.name,rounds:0,wins:0,losses:0,ties:0,points:0};
        row.rounds++;
        row.points+=player.score;
        if(player.score>other.score)row.wins++;
        else if(player.score<other.score)row.losses++;
        else row.ties++;
        opponents.set(other.id,row);
      }
    }
  }
  return [...opponents.values()].sort((a,b)=>b.rounds-a.rounds||a.name.localeCompare(b.name,'ja'));
}
function renderOpponentStats(sets,mode){
  const rows=opponentStats(sets,mode,selectedPlayerId);
  return '<details class="score-reference"><summary>対戦相手別の成績</summary>'+
    '<p class="hint">同卓した半荘で、相手より得点が高ければ勝ち、同点は引き分け。勝率は勝ち数÷同卓数。必要人数の得点がそろった半荘を集計します。</p>'+
    (rows.length?'<div style="overflow-x:auto"><table class="history-table" style="white-space:nowrap"><thead><tr><th>相手</th><th>同卓数</th><th>勝</th><th>負</th><th>分</th><th>勝率</th><th>自分の平均pt</th></tr></thead><tbody>'+
      rows.map(r=>`<tr><th scope="row">${esc(r.name)}</th><td>${r.rounds}</td><td>${r.wins}</td><td>${r.losses}</td><td>${r.ties}</td><td>${(r.wins*100/r.rounds).toFixed(1)}%</td><td>${(r.points/r.rounds).toFixed(1)}</td></tr>`).join('')+
      '</tbody></table></div>':'<p class="hint">この条件で集計できる対戦相手はいません。</p>')+'</details>';
}
function renderPlayerStats(){
  const matches=playerStatsRange?set=>inPeriod(set,playerStatsRange):playerStatsAllTime?()=>true:statsDateFilter();
  const mode=playerStatsMode;
  const sets=savedSets().filter(matches);
  if(mode==='trend'){
    sets.sort((a,b)=>(a.date||'').localeCompare(b.date||'')||Number(a.sequence||0)-Number(b.sequence||0));
    renderPlayerTrends(sets);
    return;
  }
  const totals={rounds:0,pt:0,chips:0,yen:0,lasts:0,ranks:[0,0,0,0]};
  let hasMixedChips=false;
  for(const set of sets){
    const playedRules=new Set(set.rounds
      .filter(round=>Object.values(round.scores||{}).some(score=>score!=null&&score!==''&&score!=='skip'))
      .map(round=>roundRule(round.mode)));
    const includeChips=mode==='all'||(playedRules.size===1&&playedRules.has(mode));
    for(const result of setResults(set,mode)){
      if(result.id!==selectedPlayerId)continue;
      if(includeChips)totals.chips+=result.chips;
      totals.yen+=includeChips?result.yen:result.pt*Number(set.rate||0);
      if(!includeChips&&playedRules.size>1&&playedRules.has(mode)&&result.chips!==0)hasMixedChips=true;
      totals.rounds+=result.rounds;
      totals.pt+=result.pt;
      totals.lasts+=result.lasts;
      result.ranks.forEach((count,i)=>totals.ranks[i]+=count);
    }
  }
  const ranked=totals.ranks.reduce((sum,count)=>sum+count,0);
  const incomplete=totals.rounds-ranked;
  $('playerStatsIncomplete').hidden=mode==='all'||incomplete===0;
  $('playerRankHint').hidden=mode==='all';
  $('playerStatsIncomplete').textContent=`点数がそろっていない ${incomplete} 半荘は着順の集計から除外しています。`;
  $('playerStatsChipsNote').hidden=!hasMixedChips;
  const percent=count=>ranked?(count*100/ranked).toFixed(1)+'%':'—';
  const averageRank=ranked?(totals.ranks.reduce((sum,count,i)=>sum+count*(i+1),0)/ranked).toFixed(2):'—';
  const averagePt=totals.rounds?(totals.pt/totals.rounds).toFixed(2)+' pt':'—';
  const peers=aggregateStats(sets,mode).filter(r=>r.rankingVisible);
  const rankCount=r=>r.ranks.reduce((sum,n)=>sum+n,0);
  const ratio=(r,n)=>rankCount(r)?n/rankCount(r):null;
  function placement(metric,ascending=false){
    const player=peers.find(r=>r.id===selectedPlayerId);
    const score=player?metric(player):null;
    if(score==null)return '';
    const ahead=peers.filter(r=>{
      const other=metric(r);
      return other!=null&&(ascending?other<score:other>score);
    }).length;
    return '（'+(ahead+1)+'位）';
  }
  const metrics=[
    ['対局数',totals.rounds,r=>r.rounds],
    ['累計pt',fmt(totals.pt)+' pt',r=>r.pt],
    ['累計チップ',fmt(totals.chips)+' 枚',r=>r.chips],
    ['累計収支',fmt(totals.yen)+' pt',r=>r.yen]
  ];
  if(mode!=='all')metrics.push(
    ['トップ率',percent(totals.ranks[0]),r=>ratio(r,r.ranks[0])],
    ['連対率',percent(totals.ranks[0]+totals.ranks[1]),r=>ratio(r,r.ranks[0]+r.ranks[1])],
    ['ラス率',percent(totals.lasts),r=>ratio(r,r.lasts),true],
    ['平均順位',averageRank,r=>ratio(r,r.ranks.reduce((sum,n,i)=>sum+n*(i+1),0)),true],
    ['平均pt',averagePt,r=>r.rounds?r.pt/r.rounds:null],
    ['着順内訳',totals.ranks.slice(0,mode==='normal'?3:4).map((n,i)=>`${i+1}着 ${n}回`).join(' ／ ')]
  );
  $('playerStatsResults').innerHTML='<table class="history-table"><tbody>'+metrics.map(([label,result,metric,ascending])=>
    `<tr><th scope="row">${label}</th>${metric?`<td class="metric-value${String(result).startsWith('-')?' negative':''}">${result}</td><td class="metric-rank">${placement(metric,ascending)}</td>`:`<td class="rank-breakdown" colspan="2">${result}</td>`}</tr>`).join('')+'</tbody></table>'+renderOpponentStats(sets,mode);
}
function openPlayerStats(id,name,mode='all',allTime=false,period=''){
  playerStatsRange=period;
  playerStatsAllTime=allTime;
  selectedPlayerId=id;
  $('playerStatsTitle').textContent=name+'の個人成績';
  selectPlayerStatsTab(mode);
  $('playerStatsDialog').showModal();
}
function selectPlayerStatsTab(mode){
  playerStatsMode=mode;
  $('playerStatsPeriod').textContent=(playerStatsRange?periodLabel(playerStatsRange):playerStatsAllTime?'全期間':statsPeriodLabel())+' ・ '+(mode==='all'?'すべてのルール':mode==='trend'?'すべてのルール・推移':roundLabel(mode));
  for(const tab of $('playerStatsTabs').querySelectorAll('[role="tab"]')){
    const selected=tab.dataset.mode===mode;
    tab.classList.toggle('active',selected);
    tab.setAttribute('aria-selected',String(selected));
    tab.tabIndex=selected?0:-1;
    if(selected)$('playerStatsResults').setAttribute('aria-labelledby',tab.id);
  }
  renderPlayerStats();
}
// Everything on the statistics page except the set history. Returns the displayed totals.
function renderStandings(sets){
  const matches=statsDateFilter();
  $('totalsPanelContext').textContent=statsPeriodLabel()+' ・ '+$('totalsMode').selectedOptions[0].textContent;
  $('ratingPanelContext').textContent='現在R：全期間 ・ '+$('ratingMode').selectedOptions[0].textContent;
  if(!$('ratingPanel').hidden)renderRatings(sets,statsDateFilter('ratingTrend'));
  for(const kind of ['monthly','yearly'])if(!$(kind+'Panel').hidden)renderRanking(kind,sets);
  const mode=$('totalsMode').value;
  const rows=aggregateStats(sets.filter(matches),mode).filter(r=>r.rankingVisible);
  const rankCount=mode==='all'?0:roundSize(mode);
  const headings=['プレイヤー','累計ポイント','収支','通算セット数','通算半荘数','通算チップ','トップ率','ラス率',...Array.from({length:rankCount},(_,i)=>(i+1)+'着')];
  $('statsTable').innerHTML=sortedTable('statsTable',headings,rows,r=>{
    const ranked=r.ranks.reduce((sum,n)=>sum+n,0);
    return [r.name,r.pt,r.yen,r.sets,r.rounds,r.chips,ranked?r.ranks[0]/ranked:null,ranked?r.lasts/ranked:null,...r.ranks];
  })+'<tbody>'+rows.map(r=>{
    const ranked=r.ranks.reduce((sum,n)=>sum+n,0);
    const percent=n=>ranked?(100*n/ranked).toFixed(1)+'%':'—';
    const cells=[fmt(r.pt)+' pt',fmt(r.yen)+' pt',r.sets,r.rounds,fmt(r.chips),percent(r.ranks[0]),percent(r.lasts),...r.ranks.slice(0,rankCount)];
    return `<tr><td><button class="player-stats-link" data-player-stats="${esc(r.id)}">${esc(r.name)}<span aria-hidden="true">›</span></button></td>${cells.map((v,i)=>`<td class="${(i<2||i===4)&&String(v).startsWith('-')?'negative':''}">${v}</td>`).join('')}</tr>`;
  }).join('')+'</tbody>';
  bindTableSort('statsTable');
  const reversed=$('statsPeriod').value==='range'&&$('statsFrom').value&&$('statsTo').value&&$('statsFrom').value>$('statsTo').value;
  $('statsNote').textContent=reversed?'終了日は開始日以降にしてください。':rows.length?'通算半荘は点数を入力した回数です。着順と割合は対局人数分の点数がそろった半荘で集計します。同点は同順位です。':'まだ集計できるデータがありません。';
  return rows;
}
function filterHistory(history){
  history.sort((a,b)=>(b.set.date||'').localeCompare(a.set.date||'')||Number(b.set.sequence||0)-Number(a.set.sequence||0));
  const playerFilter=$('historyPlayer');
  const previousPlayer=playerFilter.value;
  const names=[...new Set(history.flatMap(({set})=>setResults(set).map(player=>player.name)))].sort((a,b)=>a.localeCompare(b,'ja'));
  playerFilter.replaceChildren(new Option('すべて',''),...names.map(name=>new Option(name,name)));
  playerFilter.value=names.includes(previousPlayer)?previousPlayer:'';
  const rule=$('historyRule').value;
  return history.filter(({set})=>{
    const playerIds=set.players.filter(p=>(master.find(m=>m.id===p.masterId)?.name||p.name)===playerFilter.value).map(p=>p.id);
    if(!rule)return !playerFilter.value||playerIds.length>0;
    return set.rounds.some(round=>roundRule(round.mode)===rule&&(!playerFilter.value||playerIds.some(id=>{
      const score=round.scores?.[id];
      return score!=null&&score!==''&&score!=='skip';
    })));
  });
}
// Years, months and sets the user opened or closed. Kept while redrawing, forgotten when the filter changes.
const historyToggled=new Map();
let historyFilterKey='';
function historySetKey(set){return 'set:'+(set.archiveId||(set.date||'')+'#'+(set.sequence||1))}
function groupHistory(filtered){
  const years=new Map();
  for(const entry of filtered){
    const month=/^\d{4}-\d{2}$/.test(setMonth(entry.set))?setMonth(entry.set):'';
    const year=month.slice(0,4);
    if(!years.has(year))years.set(year,{year,count:0,months:new Map()});
    const group=years.get(year);
    group.count++;
    if(!group.months.has(month))group.months.set(month,[]);
    group.months.get(month).push(entry);
  }
  return [...years.values()];
}
// history → year → month → sets by day. renderCard(entry) returns one set's card.
function renderHistory(history,renderCard){
  const filtered=filterHistory(history);
  const key=JSON.stringify([$('historyPlayer').value,$('historyRule').value]);
  if(key!==historyFilterKey){historyToggled.clear();historyFilterKey=key;}
  const isOpen=(id,initial)=>historyToggled.get(id)??initial;
  // Only the newest month starts open. A short filtered result needs no folding.
  const all=key!=='["",""]'&&filtered.length<=15;
  const fold=(id,initial,className,title,count,body)=>`<details class="${className}" data-history-key="${id}"${isOpen(id,initial)?' open':''}><summary>${title}<span class="history-count">${count}セット</span></summary>${body}</details>`;
  $('historyList').innerHTML=groupHistory(filtered).map(({year,count,months},yearIndex)=>
    fold('year:'+year,all||yearIndex===0,'history-year',year?year+'年':'日付不明',count,[...months].map(([month,entries],monthIndex)=>{
      const cards=entries.map(renderCard).join('');
      return month?fold('month:'+month,all||(yearIndex===0&&monthIndex===0),'history-month',Number(month.slice(5))+'月',entries.length,cards):cards;
    }).join(''))
  ).join('')||'<p class="hint">条件に合うセットはありません。</p>';
}
function bindHistoryFolding(){
  // Record only what the user presses; "toggle" would also fire for the initial state.
  $('historyList').addEventListener('click',event=>{
    const details=event.target.closest('summary')?.parentElement;
    if(details?.dataset.historyKey)historyToggled.set(details.dataset.historyKey,!details.open);
  });
}
function historyCard(set,{label='',edit='',remove='',share=''}={}){
  const results=setResults(set);
  const key=historySetKey(set);
  const day=/^\d{4}\/\d{2}\/\d{2}$/.test(set.date||'')?set.date.slice(5).split('/').map(Number).join('/'):set.date||'日付不明';
  return `<details class="history-card" data-history-key="${esc(key)}"${historyToggled.get(key)?' open':''}><summary>${esc(day)} - ${esc(set.sequence||1)} ${label}　${results.length}人 <span class="pill">${[...new Set(set.rounds.map(round=>roundLabel(round.mode)))].join(" ／ ")||"ルール未設定"}</span></summary><p class="hint">ポイント倍率 ${esc(set.rate??"—")} ／ チップレート ${esc(set.chipRate??"—")} pt/枚</p><div class="history-actions">${edit}${remove}${share}</div><table class="history-table"><thead><tr><th>名前</th><th>pt</th><th>チップ</th><th>精算額</th></tr></thead><tbody>${results.map(r=>`<tr><td>${esc(r.name)}</td><td>${fmt(r.pt)}</td><td>${fmt(r.chips)}</td><td>${fmt(r.yen)}pt</td></tr>`).join('')}</tbody></table>${renderSetBreakdown(set)}</details>`;
}
function bindStatsControls(){
  $('showTotals').onclick=()=>selectStatsView('totals');
  $('showRating').onclick=()=>selectStatsView('rating');
  $('showMonthly').onclick=()=>selectStatsView('monthly');
  $('showYearly').onclick=()=>selectStatsView('yearly');
  for(const id of ['statsPeriod','statsMonth','statsFrom','statsTo','totalsMode','ratingMode','ratingTrendPeriod','ratingTrendMonth','ratingTrendFrom','ratingTrendTo'])$(id).onchange=renderStats;
  $('historyPlayer').onchange=$('historyRule').onchange=renderStats;
  $('ratingTable').onclick=e=>{
    const button=e.target.closest('[data-rating-player]');
    if(!button)return;
    ratingPlayerId=button.dataset.ratingPlayer;
    renderRatings(savedSets(),statsDateFilter('ratingTrend'));
    openPlayerStats(ratingPlayerId,button.firstChild.textContent,$('ratingMode').value,true);
  };
  $('statsTable').onclick=e=>{
    const button=e.target.closest('[data-player-stats]');
    if(!button)return;
    openPlayerStats(button.dataset.playerStats,button.firstChild.textContent);
  };
  $('playerStatsTabs').onclick=e=>{
    const tab=e.target.closest('[role="tab"]');
    if(tab)selectPlayerStatsTab(tab.dataset.mode);
  };
  $('playerStatsTabs').onkeydown=e=>{
    const tabs=[...$('playerStatsTabs').querySelectorAll('[role="tab"]')];
    const index=tabs.indexOf(e.target);
    const target={ArrowLeft:(index+tabs.length-1)%tabs.length,ArrowRight:(index+1)%tabs.length,Home:0,End:tabs.length-1}[e.key];
    if(index<0||target===undefined)return;
    e.preventDefault();
    selectPlayerStatsTab(tabs[target].dataset.mode);
    tabs[target].focus();
  };
  bindHistoryFolding();
  bindRanking('monthly');
  bindRanking('yearly');
}
