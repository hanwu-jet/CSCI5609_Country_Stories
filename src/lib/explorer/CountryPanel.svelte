<script lang="ts">
	import * as d3 from 'd3';
	import { explorer } from './state.svelte';
	import type { ExplorerData, Profile } from './types';
	import { HALF_COLOR, HAPPY_STOPS, happyColor, money, people, pointAt, signed, windowLabel } from './util';

	let { data }: { data: ExplorerData } = $props();

	let c = $derived(data.countries.find((d) => d.whrName === explorer.selected) ?? null);
	let p = $derived(c ? pointAt(c, explorer.year) : undefined);
	let nInWindow = $derived(data.countries.filter((d) => pointAt(d, explorer.year)).length);

	// two small charts over time (never one chart with two y-axes)
	let W = $state(320);
	const H = 92;
	const m = { t: 20, r: 10, b: 20, l: 40 };
	let x = $derived(d3.scaleLinear().domain([2011, 2025]).range([m.l, W - m.r]));
	let yLad = $derived(d3.scaleLinear().domain(padded(c?.series.map((s) => s.ladder) ?? [4, 6], 0.3)).range([H - m.b, m.t]));
	let yGdp = $derived(
		d3.scaleLog().domain(padded(c?.series.map((s) => s.gdp).filter((v): v is number => v != null) ?? [1e3, 1e4], 0.08, true)).range([H - m.b, m.t])
	);
	function padded(vals: number[], pad: number, log = false): [number, number] {
		const [lo, hi] = d3.extent(vals) as [number, number];
		return log ? [lo / (1 + pad), hi * (1 + pad)] : [lo - pad, hi + pad];
	}
	type S = { y: number; ladder: number; gdp: number | null };
	const ladLine = (ss: S[]) => d3.line<S>().x((s) => x(s.y)).y((s) => yLad(s.ladder))(ss) ?? '';
	const ladArea = (ss: S[]) => d3.area<S>().x((s) => x(s.y)).y0(H - m.b).y1((s) => yLad(s.ladder))(ss) ?? '';
	const gdpLine = (ss: S[]) => d3.line<S>().defined((s) => s.gdp != null).x((s) => x(s.y)).y((s) => yGdp(s.gdp!))(ss) ?? '';
	const gdpArea = (ss: S[]) =>
		d3.area<S>().defined((s) => s.gdp != null).x((s) => x(s.y)).y0(H - m.b).y1((s) => yGdp(s.gdp!))(ss) ?? '';

	const FACTORS: { key: keyof Profile; label: string }[] = [
		{ key: 'c_gdp', label: 'GDP' },
		{ key: 'c_social', label: 'Social support' },
		{ key: 'c_health', label: 'Healthy life' },
		{ key: 'c_freedom', label: 'Freedom' },
		{ key: 'c_trust', label: 'Low corruption' },
		{ key: 'c_generosity', label: 'Generosity' }
	];
	const medians = $derived(
		Object.fromEntries(FACTORS.map((f) => [f.key, d3.median(data.countries, (d) => d.avg?.[f.key] ?? undefined) ?? 0]))
	);
	let fx = $derived(d3.scaleLinear().domain([0, 2.1]).range([0, Math.max(90, W - 112 - 44)]));

	const CONTEXT: { key: keyof Profile; label: string; fmt: (v: number) => string }[] = [
		{ key: 'homicide', label: 'Homicides per 100k', fmt: (v) => v.toFixed(1) },
		{ key: 'fertility', label: 'Births per woman', fmt: (v) => v.toFixed(2) },
		{ key: 'gini', label: 'Gini index', fmt: (v) => v.toFixed(1) },
		{ key: 'unemployment', label: 'Unemployment', fmt: (v) => v.toFixed(1) + '%' }
	];
	const quick = ['Finland', 'Costa Rica', 'China', 'India', 'Lebanon'];
	const GREEN = '#1F9D6B';
	const ORANGE = '#EB6834';
	// where the score sits on the 0–10 ladder (the strip under the big number)
	const strip = d3.scaleLinear().domain([0, 10]).range([0, 100]);
</script>

<div class="panel" aria-live="polite" bind:clientWidth={W}>
	{#if !c}
		<div class="glance">
			<p class="glance-t">What the data say</p>
			<p class="stat" style="--c:{GREEN}"><b>+0.54</b> points of life evaluation for every doubling of income</p>
			<p class="stat" style="--c:{HALF_COLOR.poorer}">An extra $1,000 is worth <b>25×</b> more at $2k than at $60k</p>
			<p class="stat" style="--c:#E5484D"><b>45 of 122</b> countries that got richer since 2011–14 became less happy</p>
		</div>
		<p class="pick">Click any country, or start with</p>
		<div class="chips">
			{#each quick as q (q)}<button onclick={() => (explorer.selected = q)}>{q}</button>{/each}
		</div>
	{:else}
		<div class="head">
			<div>
				<h3>{c.name}</h3>
				<p class="sub">
					{c.region}{c.income ? ` · ${c.income.toLowerCase()}` : ''}
				</p>
			</div>
			<button class="close" aria-label="Clear selection" onclick={() => (explorer.selected = null)}>×</button>
		</div>

		{#if p}
			<div class="hero">
				<p class="score">{p.ladder.toFixed(2)}</p>
				<div class="meta">
					<span class="rank">#{p.rank} of {nInWindow}</span>
					<span>life evaluation, {windowLabel(p.y)}</span>
				</div>
			</div>
			<div class="ladder" aria-hidden="true" style="--ramp: linear-gradient(90deg, {HAPPY_STOPS.join(', ')})">
				<span class="mark" style="left:{strip(p.ladder)}%; background:{happyColor(p.ladder)}"></span>
				<span class="end">0</span><span class="end right">10</span>
			</div>
			<div class="facts">
				{#if p.gdp}<span><b>{money(p.gdp)}</b> per person</span>{/if}
				{#if p.pop}<span><b>{people(p.pop)}</b> people</span>{/if}
				{#if c.half}<span class="tag" style="--c:{HALF_COLOR[c.half]}">{c.half} half by income</span>{/if}
			</div>
		{:else}
			<p class="hint">No survey in {windowLabel(explorer.year)}.</p>
		{/if}

		<svg width={W} height={H} aria-label="Life evaluation over time">
			<defs>
				<linearGradient id="cp-lad" x1="0" x2="0" y1="0" y2="1">
					<stop offset="0%" stop-color={GREEN} stop-opacity="0.45" />
					<stop offset="100%" stop-color={GREEN} stop-opacity="0" />
				</linearGradient>
				<linearGradient id="cp-gdp" x1="0" x2="0" y1="0" y2="1">
					<stop offset="0%" stop-color={ORANGE} stop-opacity="0.4" />
					<stop offset="100%" stop-color={ORANGE} stop-opacity="0" />
				</linearGradient>
			</defs>
			<text class="mini" x={m.l} y="11">Life evaluation</text>
			{#each yLad.ticks(3) as t (t)}<text class="tick" x={m.l - 7} y={yLad(t)} dy="0.32em" text-anchor="end">{t}</text>{/each}
			<path d={ladArea(c.series)} fill="url(#cp-lad)" />
			<path class="spark" stroke={GREEN} d={ladLine(c.series)} />
			{#if p}<circle cx={x(p.y)} cy={yLad(p.ladder)} r="4.5" class="now" />{/if}
			{#each [2011, 2018, 2025] as t (t)}<text class="tick" x={x(t)} y={H - 4} text-anchor="middle">{t}</text>{/each}
		</svg>
		{#if c.series.some((s) => s.gdp != null)}
			<svg width={W} height={H} aria-label="GDP per capita over time">
				<text class="mini" x={m.l} y="11">GDP per capita</text>
				{#each yGdp.ticks(2).filter((_, i, a) => i % Math.ceil(a.length / 3) === 0) as t (t)}<text class="tick" x={m.l - 7} y={yGdp(t)} dy="0.32em" text-anchor="end">{money(t)}</text>{/each}
				<path d={gdpArea(c.series)} fill="url(#cp-gdp)" />
				<path class="spark" stroke={ORANGE} d={gdpLine(c.series)} />
				{#if p?.gdp}<circle cx={x(p.y)} cy={yGdp(p.gdp)} r="4.5" class="now" />{/if}
				{#each [2011, 2018, 2025] as t (t)}<text class="tick" x={x(t)} y={H - 4} text-anchor="middle">{t}</text>{/each}
			</svg>
		{/if}
		{#if c.change}
			<p class="delta">
				<span class="since">Since 2011–14</span>
				<span class:up={c.change.gdpPct >= 0} class:down={c.change.gdpPct < 0}>GDP {c.change.gdpPct >= 0 ? '▲' : '▼'} {Math.abs(c.change.gdpPct).toFixed(0)}%</span>
				<span class:up={c.change.ladder >= 0} class:down={c.change.ladder < 0}>happiness {c.change.ladder >= 0 ? '▲' : '▼'} {signed(c.change.ladder).slice(1)}</span>
			</p>
		{/if}

		{#if c.avg && c.avg.c_gdp != null}
			<p class="section">What the score is made of<span>2019–25 averages; white tick = median country</span></p>
			<svg width={W} height={FACTORS.length * 23 + 2} aria-label="Factor contributions compared with the median country">
				<defs>
					<linearGradient id="cp-bar">
						<stop offset="0%" stop-color="#1F98A5" />
						<stop offset="100%" stop-color="#B5DF78" />
					</linearGradient>
				</defs>
				{#each FACTORS as f, i (f.key)}
					{@const v = c.avg[f.key]}
					<text class="flabel" x="104" y={i * 23 + 14} text-anchor="end">{f.label}</text>
					{#if v != null}<rect x="112" y={i * 23 + 4} width={Math.max(0, fx(Math.max(0, v)))} height="12" rx="3" fill="url(#cp-bar)" />{/if}
					<line class="median" x1={112 + fx(medians[f.key])} x2={112 + fx(medians[f.key])} y1={i * 23} y2={i * 23 + 20} />
					<text class="fval" x={W - 2} y={i * 23 + 14} text-anchor="end">{v == null ? 'n/a' : v.toFixed(2)}</text>
				{/each}
			</svg>
			<p class="caveat">Points the report's model credits to each factor, not what people say they value.</p>
			<div class="context">
				{#each CONTEXT as k (k.key)}
					{@const v = c.avg[k.key]}
					<p><span>{k.label}</span><b>{v == null ? 'n/a' : k.fmt(v)}</b></p>
				{/each}
			</div>
		{/if}
	{/if}
</div>

<style>
	.panel { display: flex; flex-direction: column; gap: 8px; font-size: 14px; color: #0F172A; }
	.glance { display: flex; flex-direction: column; gap: 12px; margin: 2px 0 6px; }
	.glance-t { margin: 0 0 2px; font-size: 18px; font-weight: 700; color: #0B1B3F; }
	.stat {
		margin: 0; padding: 10px 12px 10px 14px; font-size: 15px; line-height: 1.45; color: #475569; border-radius: 12px;
		background: color-mix(in srgb, var(--c) 7%, white); border-left: 4px solid var(--c);
	}
	.stat b { color: var(--c); font-size: 17px; }
	.pick { margin: 8px 0 0; padding-top: 14px; border-top: 1px solid #E2E8F0; font-size: 14px; color: #64748B; }
	.chips { display: flex; flex-wrap: wrap; gap: 8px; }
	.chips button {
		font: inherit; font-size: 14px; padding: 6px 13px; border-radius: 999px; cursor: pointer;
		border: 1px solid #DCE2EA; background: #F8FAFC; color: #0F172A;
	}
	.chips button:hover { border-color: #0F172A; background: #FFFFFF; }
	h3 { margin: 0; font-size: 28px; line-height: 1.1; font-weight: 700; letter-spacing: -0.5px; }
	.sub { margin: 4px 0 0; color: #64748B; font-size: 14px; }
	.head { display: flex; justify-content: space-between; align-items: start; }
	.close { all: unset; cursor: pointer; font-size: 26px; line-height: 1; color: #94A3B8; padding: 0 4px; }
	.close:hover { color: #0F172A; }
	.hint { margin: 4px 0; color: #475569; font-size: 15px; }
	.hero { display: flex; align-items: center; gap: 14px; margin-top: 6px; }
	.score { margin: 0; font-size: 58px; font-weight: 700; line-height: 1; letter-spacing: -2px; color: #0F172A; }
	.meta { display: flex; flex-direction: column; gap: 5px; font-size: 13.5px; color: #64748B; }
	.rank {
		align-self: flex-start; padding: 3px 9px; border-radius: 999px; font-weight: 700; font-size: 13px; color: #FFFFFF;
		background: #0F172A;
	}
	.ladder { position: relative; height: 8px; margin: 6px 0 16px; border-radius: 4px; background: var(--ramp); }
	.ladder .mark {
		position: absolute; top: 50%; width: 16px; height: 16px; border-radius: 50%; transform: translate(-50%, -50%);
		border: 3px solid #FFFFFF; box-shadow: 0 2px 6px rgba(15, 23, 42, 0.35);
	}
	.ladder .end { position: absolute; top: 12px; left: 0; font-size: 11.5px; color: #94A3B8; }
	.ladder .end.right { left: auto; right: 0; }
	.facts { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; margin: 4px 0 6px; font-size: 14.5px; color: #475569; }
	.facts b { color: #0F172A; }
	.tag {
		display: inline-block; padding: 2px 10px; border-radius: 999px; font-size: 13px; color: var(--c);
		border: 1px solid var(--c); white-space: nowrap;
	}
	svg { display: block; font-family: Arial, Helvetica, sans-serif; overflow: visible; }
	.mini { font-size: 13px; fill: #1E293B; font-weight: 700; }
	.tick { font-size: 12px; fill: #94A3B8; }
	.spark { fill: none; stroke-width: 2.2; }
	.now { fill: #0F172A; stroke: #FFFFFF; stroke-width: 2; }
	.delta { margin: 0; font-size: 14px; color: #64748B; display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 14px; }
	.delta .up { color: #15803D; font-weight: 700; }
	.delta .down { color: #D13438; font-weight: 700; }
	.section { margin: 8px 0 0; padding-top: 12px; border-top: 1px solid #E2E8F0; font-size: 14px; font-weight: 700; color: #0F172A; }
	.section span { display: block; margin-top: 3px; font-weight: 400; color: #94A3B8; font-size: 12.5px; }
	.flabel { font-size: 13.5px; fill: #334155; }
	.median { stroke: #0F172A; stroke-width: 1.5; opacity: 0.8; }
	.fval { font-size: 13px; fill: #0F172A; }
	.caveat { margin: 0; font-size: 12.5px; color: #94A3B8; line-height: 1.45; }
	.context { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 4px; }
	.context p {
		margin: 0; display: flex; flex-direction: column; gap: 3px; padding: 8px 10px; border-radius: 10px;
		background: #F8FAFC; border: 1px solid #EDF1F6; font-size: 12.5px; color: #64748B;
	}
	.context b { color: #0F172A; font-size: 17px; }
</style>
