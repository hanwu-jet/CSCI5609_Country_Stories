<script lang="ts">
  import { tick } from 'svelte';
  import { resolve } from '$app/paths';
  import type { Country, ExplorerData, Point } from '../explorer/types';
  import { windowLabel } from '../explorer/util';
  let { data }: { data: ExplorerData } = $props();
  const pairs = [['Costa Rica','United States'],['India','China'],['Japan','Brazil']];
  const currency = (v: number) => '$' + Math.round(v).toLocaleString('en-US');
  let round = $state(0);
  let answers = $state<number[]>([]);
  let finished = $state(false);
  let heading = $state<HTMLHeadingElement>();
  let answerBlock = $state<HTMLDivElement>();
  let year = $derived(Math.max(...data.years));
  let rounds = $derived(pairs.map(names => names.map(name => {
    const country = data.countries.find(c => c.whrName === name);
    const point = country?.series.find(p => p.y === year);
    return country && point && Number.isFinite(point.ladder) && point.gdp != null && Number.isFinite(point.gdp) && point.gdp > 0 ? { country, point } : null;
  })).filter((r): r is {country:Country;point:Point & {gdp:number}}[] => r.every(Boolean)).filter(r=>r[0].point.ladder!==r[1].point.ladder));
  let cards = $derived(rounds[round] ?? []);
  let revealed = $derived(answers[round] !== undefined);
  let winner = $derived(cards.length === 2 && cards[0].point.ladder > cards[1].point.ladder ? 0 : 1);
  let score = $derived(answers.filter((a,i) => a === (rounds[i][0].point.ladder > rounds[i][1].point.ladder ? 0 : 1)).length);
  let compareUrl = $derived(resolve('/explorer')+'?view=overview&year='+year+'&panel=country&country='+encodeURIComponent(cards[winner]?.country.whrName ?? '')+'&compare='+encodeURIComponent(cards.map(c=>c.country.whrName).join('|')));
  async function choose(index: number) { if (revealed) return; answers = [...answers, index]; await tick(); answerBlock?.focus({preventScroll:true}); answerBlock?.scrollIntoView({block:'nearest',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'}); }
  async function next() { if (round + 1 < rounds.length) round += 1; else finished = true; await tick(); heading?.focus(); }
  async function reset() { round=0; answers=[]; finished=false; await tick(); heading?.focus(); }
</script>

<section class="gut" aria-label="Happiness intuition game">
  {#if !rounds.length}
    <p>These countries do not have matching observations for this survey window.</p>
  {:else if finished}
    <div class="finish">
      <div class="seal" aria-hidden="true"><svg viewBox="0 0 100 100"><path d="M50 7 61 17 76 14 81 28 94 36 88 50 94 64 81 72 76 86 61 83 50 93 39 83 24 86 19 72 6 64 12 50 6 36 19 28 24 14 39 17Z" fill="#e4f5ec" stroke="#158378" stroke-width="2"/><path d="m30 48 14 15 28-29" fill="none" stroke="#158378" stroke-width="6" stroke-linecap="round"/></svg></div>
      <p class="eyebrow">YOUR INTUITION, MEET THE DATA</p>
      <h2 bind:this={heading} tabindex="-1">{score} out of {rounds.length}. {score === rounds.length ? 'Plot twists spotted.' : 'A few plot twists, right?'}</h2>
      <p>Income gives us a clue. It does not tell the whole story.</p>
      <div class="recap">{#each rounds as pair,i}<div><span class="tick">{answers[i] === (pair[0].point.ladder > pair[1].point.ladder ? 0 : 1) ? '✓' : '·'}</span><span>{pair[0].country.name} <small>vs.</small> {pair[1].country.name}</span><strong>{Math.max(...pair.map(c=>c.point.ladder)).toFixed(2)}</strong></div>{/each}</div>
      <button class="primary" onclick={reset}>Play again</button>
      <p class="small">Three selected examples, not a representative sample of countries.</p>
    </div>
  {:else}
    <div class="game-heading">
      <div><p class="eyebrow">A LITTLE GUESSING GAME</p><h2 bind:this={heading} tabindex="-1">Which country rates life higher?</h2><p>One clue: income. Pick a card, then meet the countries.</p></div>
      <div class="rounds" aria-label={'Round '+(round+1)+' of '+rounds.length}>{#each rounds as _,i}<span class:current={round===i} class:done={round>i}>{i+1}</span>{/each}</div>
    </div>
    <div class="pair" class:revealed>
      {#each cards as item,i}
        <button class="country-card" class:chosen={answers[round]===i} class:winning={revealed && winner===i} disabled={revealed} onclick={()=>choose(i)} aria-label={revealed ? item.country.name+': '+item.point.ladder.toFixed(2)+' life evaluation' : 'Guess Country '+(i===0?'A':'B')+' has higher life evaluation. Income clue: '+currency(item.point.gdp)+' GDP per person, PPP'}>
          <div class="card-top"><span class="country-letter">{i===0?'A':'B'}</span><span class="card-tag">{revealed ? winner===i ? 'HIGHER SCORE' : answers[round]===i ? 'YOUR PICK' : 'REVEALED' : 'MYSTERY COUNTRY'}</span></div>
          <h3>{revealed ? item.country.name : 'Country '+(i===0?'A':'B')}</h3>
          <div class="coin-picture" aria-hidden="true"><svg viewBox="0 0 320 100">
            <path d="M18 88H302" stroke="currentColor" stroke-opacity=".17"/>
            {#each [0,1,2,3,4] as stack}{@const height = Math.max(8,Math.min(75,item.point.gdp/900 * (.32+stack*.16)))}
              <rect x={38+stack*49} y={88-height} width="35" height={height} rx="7" fill="currentColor" opacity={.18+stack*.12}/>
              <ellipse cx={55.5+stack*49} cy={88-height+4} rx="17.5" ry="5" fill="currentColor" opacity=".65"/>
            {/each}
          </svg></div>
          <div class="income"><strong>{currency(item.point.gdp)}</strong><span>GDP per person · PPP</span></div>
          {#if revealed}
            <div class="rating"><div><strong>{item.point.ladder.toFixed(2)}</strong><span>/ 10 life evaluation</span></div><div class="rating-track"><i style:width={item.point.ladder*10+'%'}></i></div><small>{item.point.lo != null && item.point.hi != null ? 'Reported interval '+item.point.lo.toFixed(2)+'–'+item.point.hi.toFixed(2) : 'Reported interval unavailable'}</small></div>
          {:else}<span class="pick-prompt">I think this one</span>{/if}
        </button>
      {/each}
      <div class="versus" aria-hidden="true">vs</div>
    </div>
    <div class="reveal-slot" aria-live="polite" aria-atomic="true">
      {#if revealed}
        <div class="answer" tabindex="-1" bind:this={answerBlock}><div><p class="eyebrow">{answers[round]===winner ? 'YOU CALLED IT.' : 'THE PLOT TWIST.'}</p><h3>{cards[winner].country.name} scores {(cards[winner].point.ladder-cards[1-winner].point.ladder).toFixed(2)} points higher.</h3><p>{cards[winner].point.gdp < cards[1-winner].point.gdp ? 'The country with less income reports the higher life evaluation here.' : 'In this pair, the country with more income also reports a higher life evaluation.'}</p></div><div class="answer-actions"><button class="primary" onclick={next}>{round===rounds.length-1?'See my results':'Next pair'}</button><a href={compareUrl}>Explore this pair</a></div></div>
      {:else}<p class="quiet"><svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10V7a5 5 0 0 1 10 0v3M5 10h14v11H5Z" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>Country names and scores unlock after your guess.</p>{/if}
    </div>
    <p class="source">Life evaluation: {windowLabel(year)} survey window · GDP: matching {year} observation, PPP per capita. Country averages do not predict an individual’s life.</p>
  {/if}
</section>

<style>
  .gut{color:#17273e;font-family:Arial,Helvetica,sans-serif}.game-heading{display:flex;justify-content:space-between;align-items:center;gap:20px;margin-bottom:22px}.eyebrow{font-size:12px!important;letter-spacing:.14em;font-weight:800;color:#487b80;margin:0 0 8px!important}h2{font-size:clamp(24px,2.5vw,34px);letter-spacing:-.035em;margin:0 0 9px;line-height:1.15}p{font-size:16px;line-height:1.5;margin:0;color:#52647a}.rounds{display:flex;gap:8px}.rounds span{width:32px;height:32px;border-radius:50%;border:1px solid #d9e3eb;display:grid;place-items:center;font-size:14px;color:#617183}.rounds .current{background:#173847;color:white;border-color:#173847}.rounds .done{background:#dcf4ed;color:#137766;border-color:#dcf4ed}.pair{display:grid;grid-template-columns:1fr 1fr;gap:24px;position:relative}.country-card{font:inherit;position:relative;text-align:left;cursor:pointer;border:1.5px solid #c5dedf;border-radius:20px;background:#eef9f7;color:#168378;padding:24px 28px;transition:transform .22s,border-color .22s,box-shadow .22s;min-width:0;overflow:hidden}.country-card:nth-child(2){background:#f1f1fe;color:#6961b2;border-color:#d5d4ec}.country-card:not(:disabled):hover{transform:translateY(-5px);box-shadow:0 14px 25px #17395213;border-color:currentColor}.country-card:focus-visible{outline:3px solid #ef9b4c;outline-offset:4px}.country-card:disabled{opacity:1;cursor:default}.country-card.winning{border:2px solid #168378}.card-top{display:flex;justify-content:space-between;align-items:center;gap:8px}.country-letter{display:grid;place-items:center;width:31px;height:31px;border:1px solid currentColor;border-radius:50%;font-weight:700}.card-tag{font-size:11px;letter-spacing:.12em;font-weight:700}h3{font-size:clamp(23px,2.4vw,32px);color:#17273e;margin:16px 0 0;letter-spacing:-.025em}.coin-picture{height:88px;margin-top:8px}.coin-picture svg{width:100%;height:100%}.income{display:flex;align-items:baseline;gap:12px;flex-wrap:wrap;margin:11px 0 0}.income strong{font-size:32px;letter-spacing:-.035em}.income span{font-size:13px;color:#536c76}.pick-prompt{display:block;text-align:center;margin-top:23px;background:#fff;border-radius:9px;padding:11px;font-weight:700;font-size:15px}.versus{position:absolute;top:47%;left:50%;transform:translate(-50%,-50%) rotate(-9deg);width:44px;height:44px;border-radius:50%;border:1px solid #d5dee7;background:#fff;color:#738090;display:grid;place-items:center;font:italic 18px Georgia,serif}.rating{margin-top:18px;border-top:1px solid #a0b6bd55;padding-top:14px}.rating>div:first-child{display:flex;align-items:baseline;gap:9px}.rating strong{font-size:38px;line-height:1}.rating span{font-size:14px;color:#52647a}.rating-track{height:5px;background:#dae5e8;border-radius:5px;margin:10px 0 7px;overflow:hidden}.rating-track i{display:block;height:100%;background:currentColor;animation:grow .5s ease-out}.rating small{font-size:12px;color:#55697b}.reveal-slot{margin:20px 0;min-height:40px}.quiet{display:flex;align-items:center;justify-content:center;gap:10px;font-size:14px}.answer{display:flex;align-items:center;justify-content:space-between;gap:28px;background:#f5f9fa;border-radius:14px;padding:20px 24px;border-left:3px solid #168378;animation:appear .3s ease-out}.answer h3{font-size:23px;margin:0 0 8px}.answer p{font-size:14px}.answer-actions{min-width:140px;display:flex;flex-direction:column;align-items:center;gap:12px}.primary{font:700 15px Arial,sans-serif;color:white;background:#176f69;border:0;border-radius:10px;padding:13px 20px;cursor:pointer}.primary:hover{background:#115b55}.answer a{font-size:14px;color:#176f69;font-weight:700;text-underline-offset:4px}.source,.small{font-size:12px!important;color:#728091!important;line-height:1.6!important}.finish{text-align:center;max-width:700px;margin:0 auto;padding:15px 0}.seal{width:90px;margin:0 auto 20px}.recap{margin:25px 0;border-top:1px solid #dae3e9}.recap>div{display:flex;align-items:center;gap:15px;padding:15px;border-bottom:1px solid #dae3e9;font-size:16px}.recap strong{margin-left:auto;color:#176f69}.recap small{font-size:14px;color:#6e7a8e}.tick{color:#176f69;font-size:20px}.finish .small{margin-top:15px}.revealed .coin-picture{height:40px}.revealed h3{margin-top:12px}.revealed .income strong{font-size:25px}button:focus-visible,a:focus-visible{outline:3px solid #ec9f57;outline-offset:3px}@keyframes appear{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:translateY(0)}}@keyframes grow{from{transform:scaleX(0);transform-origin:left}to{transform:scaleX(1);transform-origin:left}}@media(max-width:640px){.game-heading{align-items:flex-start}.rounds{gap:4px}.rounds span{width:25px;height:25px;font-size:12px}.pair{gap:12px}.country-card{padding:16px 14px;border-radius:15px}.card-tag{font-size:9px;letter-spacing:.05em}.country-letter{width:24px;height:24px}.income{gap:4px}.income strong{font-size:25px}.income span{font-size:11px}.coin-picture{height:70px}.versus{width:30px;height:30px;font-size:14px}.answer{display:block;padding:18px}.answer-actions{margin-top:16px;flex-direction:row;justify-content:space-between}.rating strong{font-size:32px}.rating span{font-size:12px}.rating small{font-size:10px}.revealed h3{font-size:22px}.source{font-size:11px!important}}@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
</style>
