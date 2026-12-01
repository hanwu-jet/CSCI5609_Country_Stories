<script lang="ts">
	import * as d3 from 'd3';
	import { explorer } from './state.svelte';
	import type { Country, ExplorerData } from './types';
	import { OUTCOME_COLOR, outcomeOf } from './util';

	let {
		data,
		active,
		onhover
	}: {
		data: ExplorerData;
		active: (c: Country) => boolean;
		onhover: (c: Country | null, ev?: MouseEvent) => void;
	} = $props();

	// as many columns of panels (at least 250px wide) as the card allows; the legend fills the next cell
	const GAP = 22;
	let gw = $state(900);
	let cols = $derived(Math.max(1, Math.floor((gw + GAP) / (250 + GAP))));
	let W = $derived(Math.floor((gw - GAP * (cols - 1)) / cols));
	const H = 210;
	const m = { t: 10, r: 14, b: 30, l: 38 };
	let iw = $derived(W - m.l - m.r);
	const ih = H - m.t - m.b;
	let x = $derived(d3.scaleLinear().domain([-50, 115]).range([0, iw]));
	const y = d3.scaleLinear().domain([-2.7, 2.1]).range([ih, 0]);

	let panels = $derived(
		data.regions.map((reg) => {
			const cs = data.countries.filter((c) => c.region === reg && c.change);
			const grew = cs.filter((c) => c.change!.gdpPct > 0);
			const gm = d3.mean(cs, (c) => Math.log1p(c.change!.gdpPct / 100)) ?? 0;
			return {
				reg,
				cs,
				gdp: (Math.exp(gm) - 1) * 100,
				lad: d3.mean(cs, (c) => c.change!.ladder) ?? 0,
				grew: grew.length,
				less: grew.filter((c) => c.change!.ladder < 0).length
			};
		})
	);
	const sign = (v: number, d = 0) => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(d);
</script>

<div class="grid" bind:clientWidth={gw} style="grid-template-columns: repeat({cols}, minmax(0, 1fr))">
	{#each panels as p (p.reg)}
		<div
			class="panel"
			class:active={explorer.region === p.reg}
			class:faded={explorer.region != null && explorer.region !== p.reg}
		>
			<button
				class="title"
				onclick={() => (explorer.region = explorer.region === p.reg ? null : p.reg)}
				aria-pressed={explorer.region === p.reg}
			>{p.reg}</button>
			<p class="stat"><b>GDP {sign(p.gdp)}%</b> · happiness <b class:neg={p.lad < 0}>{sign(p.lad, 2)}</b></p>
			<p class="stat">{p.less} of {p.grew} that grew became less happy</p>
			<svg width={W} height={H} role="img" aria-label={`${p.reg}: change in GDP against change in life evaluation`}>
				<g transform={`translate(${m.l},${m.t})`}>
					<line class="zero" x1={x(0)} x2={x(0)} y1="0" y2={ih} />
					<line class="zero" x1="0" x2={iw} y1={y(0)} y2={y(0)} />
					{#each [-2, -1, 0, 1, 2] as t (t)}<text class="tick" x="-7" y={y(t)} dy="0.32em" text-anchor="end">{t > 0 ? '+' + t : t}</text>{/each}
					{#each [-50, 0, 50, 100] as t (t)}<text class="tick" x={x(t)} y={ih + 18} text-anchor="middle">{t > 0 ? '+' : ''}{t}%</text>{/each}
					{#each p.cs as c (c.whrName)}
						{@const o = outcomeOf(c)!}
						<circle
							cx={x(Math.max(-50, Math.min(115, c.change!.gdpPct)))}
							cy={y(c.change!.ladder)}
							r={c.whrName === explorer.selected ? 6.5 : 4.2}
							fill={OUTCOME_COLOR[o]}
							class:off={!active(c)}
							class:sel={c.whrName === explorer.selected}
							role="presentation"
							onmouseenter={(ev) => onhover(c, ev)}
							onmousemove={(ev) => onhover(c, ev)}
							onmouseleave={() => onhover(null)}
							onclick={() => (explorer.selected = explorer.selected === c.whrName ? null : c.whrName)}
						/>
					{/each}
				</g>
			</svg>
		</div>
	{/each}
	<div class="legend">
		<p><span class="dot" style="background:{OUTCOME_COLOR.happier}"></span>Richer and happier</p>
		<p><span class="dot" style="background:{OUTCOME_COLOR.less}"></span>Richer, less happy</p>
		<p><span class="dot" style="background:{OUTCOME_COLOR.poorer}"></span>Poorer</p>
		<p class="note">→ change in GDP per capita<br />↑ change in life evaluation<br />2011–14 to 2023–25</p>
	</div>
</div>

<style>
	.grid { display: grid; gap: 22px 22px; }
	.panel { border-top: 1px solid #E2E8F0; padding-top: 10px; transition: opacity 200ms; }
	.panel.active { border-top: 2px solid #0F172A; padding-top: 9px; }
	.panel.faded { opacity: 0.35; }
	.title {
		all: unset; cursor: pointer; font-weight: 700; font-size: 16px; color: #0F172A;
		border-bottom: 1px dashed #94A3B8;
	}
	.title:hover { border-bottom-color: #0F172A; }
	.title:focus-visible { outline: 2px solid #0F172A; outline-offset: 2px; }
	.stat { margin: 4px 0 0; font-size: 14px; color: #64748B; }
	.stat b { color: #0F172A; font-weight: 700; }
	.stat b.neg { color: #D13438; }
	svg { display: block; margin-top: 6px; overflow: visible; font-family: Arial, Helvetica, sans-serif; }
	.zero { stroke: #DCE2EA; }
	.tick { fill: #94A3B8; font-size: 13px; }
	circle { stroke: #FFFFFF; stroke-width: 1.2; transition: opacity 250ms, r 250ms; cursor: pointer; }
	circle.off { opacity: 0.15; }
	circle.sel { stroke: #0F172A; stroke-width: 2.4; }
	.legend { display: flex; flex-direction: column; justify-content: center; gap: 10px; font-size: 15px; color: #1E293B; padding: 8px 0; }
	.legend p { margin: 0; display: flex; align-items: center; gap: 9px; }
	.legend .note { display: block; color: #64748B; font-size: 13.5px; line-height: 1.55; margin-top: 4px; }
	.dot { width: 11px; height: 11px; border-radius: 50%; display: inline-block; flex: none; }
</style>
