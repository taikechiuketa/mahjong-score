/* Keep player names visible while the on-screen keyboard is open.
   The keyboard shrinks only the visual viewport, so CSS heights (dvh) do not follow it. */
(()=>{
  const view=window.visualViewport;
  const box=document.getElementById('inputScoreScroll');
  if(!view||!box)return;
  // iOS zooms the page for inputs under 16px, which pushes the names off screen.
  // iOS still allows pinch zoom with maximum-scale; other browsers would not, so leave them alone.
  if(/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1))
    document.querySelector('meta[name="viewport"]').content+=',maximum-scale=1';
  const margin=4;
  let timer;
  const scoreInput=()=>{
    const input=document.activeElement;
    return input?.matches('#sheet input[data-score]')?input:null;
  };
  const keyboardOpen=()=>window.innerHeight-view.height*view.scale>120;
  function reset(){
    document.body.classList.remove('score-keyboard');
    box.style.maxHeight='';
    document.body.style.paddingBottom='';
  }
  function fit(){
    const input=scoreInput();
    if(!input||!keyboardOpen()){reset();return;}
    document.body.classList.add('score-keyboard');
    // Room to scroll the table up even when little content follows it.
    document.body.style.paddingBottom=Math.ceil(window.innerHeight-view.height)+'px';
    box.style.maxHeight=Math.max(140,Math.floor(view.height-margin*2))+'px';
    const top=view.offsetTop+margin,bottom=view.offsetTop+view.height-margin;
    const area=box.getBoundingClientRect();
    if(area.top<top||area.bottom>bottom)window.scrollBy(0,area.top-top);
    // Show the whole row between the fixed names and the fixed totals.
    const row=input.closest('tr').getBoundingClientRect();
    // The cells are sticky, not their rows.
    const head=box.querySelector('thead th').getBoundingClientRect().bottom;
    const total=box.querySelector('.total td').getBoundingClientRect().top;
    if(row.top<head)box.scrollTop-=head-row.top;
    else if(row.bottom>total)box.scrollTop+=Math.min(row.bottom-total,row.top-head);
  }
  function schedule(delay){clearTimeout(timer);timer=setTimeout(fit,delay);}
  box.addEventListener('focusin',()=>schedule(60));
  // Wait before restoring the layout so that a tapped button does not move away.
  box.addEventListener('focusout',()=>schedule(350));
  view.addEventListener('resize',()=>schedule(scoreInput()?60:350));
})();
