<script lang="ts">
	import * as d3 from 'd3';
	import { explorer } from './state.svelte';
	import type { Country, ExplorerData } from './types';
	import { ANCHORS, HALF_COLOR, NEUTRAL, money, pointAt, windowLabel } from './util';

	let {
		data,
		active,
		onhover,
		compact = false,
		height: fixedHeight
	}: {
		data: ExplorerData;
		active: (c: Country) => boolean;
		onhover: (c: Country | null, ev?: MouseEvent) => void;
		compact?: boolean;
		height?: number;
	} = $props();

	let m = $derived(compact ? { t: 28, r: 16, b: 42, l: 40 } : { t: 34, r: 20, b: 52, l: 52 });
	let width = $state(640);
	// close to square on narrow cards, never taller than a laptop screen on wide ones
	let height = $derived(fixedHeight ?? (compact ? 280 : Math.round(Math.min(500, Math.max(340, width * 0.78)))));
	let iw = $derived(Math.max(80, width - m.l - m.r));
	let ih = $derived(height - m.t - m.b);

	let x = $derived(
		explorer.logX
			? d3.scaleLog().domain([700, 170000]).range([0, iw])
			: d3.scaleLinear().domain([0, 145000]).range([0, iw])
	);
	let y = $derived(d3.scaleLinear().domain([1.2, 8.2]).range([ih, 0]));
	let r = $derived(d3.scaleSqrt().domain([0, 1.45e9]).range(compact ? [2.3, 19] : [2.8, 28]));

	let xTicks = $derived(
		compact
			? explorer.logX ? [1000, 5000, 20000, 100000] : [0, 50000, 100000]
			: explorer.logX ? [1000, 2000, 5000, 10000, 20000, 50000, 100000] : [0, 25000, 50000, 75000, 100000, 125000]
	);

	// bubbles for the current survey window, largest first so small countries stay clickable on top
	let points = $derived(
		data.countries
			.map((c) => ({ c, p: pointAt(c, explorer.year) }))
			.filter((d) => d.p && d.p.gdp != null && d.p.ladder != null)
			.sort((a, b) => (b.p!.pop ?? 0) - (a.p!.pop ?? 0))
	);

	// the 2019–25 cross-country trend: a straight line in log space (FP1 finding 1), labeled directly
	const f = $derived(data.fits.all);
	let trend = $derived(
		d3.line()(d3.range(f.min, f.max + 0.01, 0.04).map((lg) => [x(Math.exp(lg)), y(f.a + f.b * lg)] as [number, number]))
	);
	let xMedian = $derived(x(data.medianGdp));

	let selected = $derived(data.countries.find((c) => c.whrName === explorer.selected) ?? null);
	let trail = $derived(
		selected
			? selected.series.filter((s) => s.gdp != null).map((s) => ({ s, px: x(s.gdp!), py: y(s.ladder) }))
			: []
	);
	let trailNow = $derived(trail.find((t) => t.s.y === explorer.year) ?? trail[trail.length - 1]);
	let anchors = $derived(points.filter((d) =>
		(compact ? (width < 380 ? ['Finland', 'Afghanistan'] : ['Finland', 'China', 'Afghanistan']) : ANCHORS).includes(d.c.whrName)
		&& d.c.whrName !== explorer.selected
	));
	const gradOf = (c: Country) => `url(#sc-${c.half ?? 'none'})`;
	const GRADS = [
		{ id: 'poorer', c: HALF_COLOR.poorer },
		{ id: 'richer', c: HALF_COLOR.richer },
		{ id: 'none', c: NEUTRAL }
	];
</script>

<div class="wrap" class:compact bind:clientWidth={width}>
	<svg {width} {height} role="img" aria-label="Scatter plot of life evaluation against GDP per capita, one bubble per country">
		<defs>
			{#each GRADS as g (g.id)}
				<radialGradient id={`sc-${g.id}`} cx="38%" cy="34%" r="72%">
					<stop offset="0%" stop-color={d3.interpolateRgb(g.c, '#ffffff')(0.55)} />
					<stop offset="62%" stop-color={g.c} />
					<stop offset="100%" stop-color={d3.interpolateRgb(g.c, '#0F172A')(0.18)} />
				</radialGradient>
			{/each}
			<filter id="sc-glow" x="-50%" y="-50%" width="200%" height="200%">
				<feDropShadow dx="0" dy="3" stdDeviation="4" flood-color="#0F172A" flood-opacity="0.28" />
			</filter>
		</defs>
		<g transform={`translate(${m.l},${m.t})`}>
			<text class="watermark" x={iw - 4} y={ih - 14} text-anchor="end" style={`font-size:${Math.round(Math.min(118, iw * 0.21))}px`}
				>{windowLabel(explorer.year)}</text
			>
			{#each y.ticks(compact ? 4 : 7) as t (t)}
				<line class="grid" x1="0" x2={iw} y1={y(t)} y2={y(t)} />
				<text class="tick" x="-10" y={y(t)} dy="0.32em" text-anchor="end">{t}</text>
			{/each}
			{#each xTicks as t (t)}
				<line class="grid" x1={x(Math.max(t, 1))} x2={x(Math.max(t, 1))} y1="0" y2={ih} />
				<text class="tick" x={x(Math.max(t, 1))} y={ih + (compact ? 16 : 22)} text-anchor="middle">{t === 0 ? '$0' : money(t)}</text>
			{/each}
			<text class="axis-label" x={iw / 2} y={ih + (compact ? 34 : 46)} text-anchor="middle">
				GDP per capita (PPP){compact ? (explorer.logX ? ' · log' : '') : (explorer.logX ? ', log scale' : ', dollars')}
			</text>
			<text class="axis-label" transform={`translate(${compact ? -28 : -38},${ih / 2}) rotate(-90)`} text-anchor="middle">Life evaluation (0–10)</text>

			<!-- the two halves, labeled where they meet -->
			<line class="divider" x1={xMedian} x2={xMedian} y1="-6" y2={ih} />
			{#if compact}
				<text class="half" x="0" y="-12" fill={HALF_COLOR.poorer}>Poorer half</text>
				<text class="half" x={iw} y="-12" text-anchor="end" fill={HALF_COLOR.richer}>Richer half</text>
			{:else if xMedian > 120}
				<text class="half" x={xMedian - 10} y="-12" text-anchor="end" fill={HALF_COLOR.poorer}>← Poorer half</text>
				<text class="half" x={xMedian + 10} y="-12" fill={HALF_COLOR.richer}>Richer half →</text>
			{:else}
				<text class="half" x={xMedian + 10} y="-12" fill="#c9cfda"
					>split at {money(data.medianGdp)}: <tspan fill={HALF_COLOR.poorer}>poorer</tspan> / <tspan fill={HALF_COLOR.richer}
						>richer</tspan
					> half</text
				>
			{/if}

			<path class="trend" d={trend} />
			<!-- The fitted relationship uses the 2019–25 country averages, not only the selected window. -->
			<g class="trend-key" transform={`translate(14,${y(7.85)})`}>
				<line x1="0" x2={compact ? 19 : 34} y1="0" y2="0" />
				<text x={compact ? 26 : 44} dy="0.35em">{#if compact}2019–25 trend{:else}<tspan class="strong">+{(f.b * Math.LN2).toFixed(2)}</tspan> points per doubling of income{/if}</text>
			</g>

			<g class="bubbles">
				{#each points as { c, p } (c.whrName)}
					<circle
						class="bubble"
						class:dim={!active(c)}
						class:sel={c.whrName === explorer.selected}
						class:hov={c.whrName === explorer.hovered}
						style={`transform: translate(${x(p!.gdp!)}px, ${y(p!.ladder)}px)`}
						r={r(p!.pop ?? 0)}
						fill={gradOf(c)}
						role="button"
						tabindex="-1"
						aria-label={`${c.name}: ${p!.ladder.toFixed(2)}`}
						onmouseenter={(ev) => onhover(c, ev)}
						onmousemove={(ev) => onhover(c, ev)}
						onmouseleave={() => onhover(null)}
						onclick={() => (explorer.selected = explorer.selected === c.whrName ? null : c.whrName)}
						onkeydown={(ev) => ev.key === 'Enter' && (explorer.selected = c.whrName)}
					/>
				{/each}
			</g>

			{#each anchors as { c, p } (c.whrName)}
				{@const px = x(p!.gdp!)}
				{@const rr = r(p!.pop ?? 0)}
				{@const left = px + rr + 5 + c.name.length * (compact ? 5.8 : 7.4) > iw + m.r}
				<text
					class="anchor"
					class:dimtext={!active(c)}
					text-anchor={left ? 'end' : 'start'}
					style={`transform: translate(${left ? px - rr - 5 : px + rr + 5}px, ${y(p!.ladder) + 4.5}px)`}
				>{c.name}</text>
			{/each}

			{#if selected && trail.length}
				<path class="trail" d={d3.line()(trail.map((t) => [t.px, t.py] as [number, number]))} />
				{#each trail as t (t.s.y)}
					<circle class="trail-dot" class:now={t.s.y === explorer.year} cx={t.px} cy={t.py} r={t.s.y === explorer.year ? 5.5 : 3} />
				{/each}
				{@const flip = trailNow.px + 12 + selected.name.length * 9 > iw + m.r}
				{@const labelX = compact ? Math.max(0, Math.min(iw - selected.name.length * 6.8, trailNow.px + 10)) : flip ? trailNow.px - 12 : trailNow.px + 12}
				<text class="sel-label" x={labelX} y={compact ? Math.max(12, trailNow.py - 12) : trailNow.py - 12} text-anchor={!compact && flip ? 'end' : 'start'}
					>{selected.name}</text
				>
			{/if}
		</g>
	</svg>
</div>

<style>
	.wrap { width: 100%; min-width: 0; }
	svg { display: block; max-width: 100%; overflow: visible; font-family: Arial, Helvetica, sans-serif; }
	.watermark { font-weight: 700; fill: rgba(15, 23, 42, 0.05); letter-spacing: -2px; }
	.grid { stroke: #EDF0F5; }
	.tick { fill: #64748B; font-size: 14px; }
	.axis-label { fill: #334155; font-size: 15px; }
	.divider { stroke: rgba(15, 23, 42, 0.25); stroke-dasharray: 3 4; }
	.half { font-size: 14px; font-weight: 700; }
	.trend { fill: none; stroke: #334155; stroke-width: 1.6; stroke-dasharray: 7 5; opacity: 0.75; }
	.trend-key line { stroke: #334155; stroke-width: 1.8; stroke-dasharray: 7 5; }
	.trend-key text { font-size: 15px; fill: #475569; }
	.trend-key .strong { font-weight: 700; fill: #0F172A; }
	.bubble {
		stroke: #FFFFFF;
		stroke-width: 0.9;
		opacity: 0.9;
		cursor: pointer;
		transition: transform 750ms cubic-bezier(0.4, 0, 0.2, 1), opacity 300ms, r 750ms;
	}
	.bubble.dim { opacity: 0.12; }
	.bubble.hov { stroke: #0F172A; stroke-width: 2; opacity: 1; }
	.bubble.sel { stroke: #0F172A; stroke-width: 2.6; opacity: 1; filter: url(#sc-glow); }
	.anchor {
		font-size: 13.5px; fill: #1E293B; pointer-events: none; paint-order: stroke; stroke: #FFFFFF; stroke-width: 4px;
		transition: transform 750ms cubic-bezier(0.4, 0, 0.2, 1), opacity 300ms;
	}
	.anchor.dimtext { opacity: 0.25; }
	.trail { fill: none; stroke: #0F172A; stroke-width: 1.8; opacity: 0.8; }
	.trail-dot { fill: #0F172A; opacity: 0.5; }
	.trail-dot.now { opacity: 1; }
	.sel-label { font-size: 17px; font-weight: 700; fill: #0F172A; paint-order: stroke; stroke: #FFFFFF; stroke-width: 5px; }
	.compact svg { overflow: hidden; }
	.compact .tick { font-size: 10px; }
	.compact .axis-label { font-size: 11px; }
	.compact .half { font-size: 10px; }
	.compact .trend-key text { font-size: 9px; }
	.compact .anchor { font-size: 10.5px; stroke-width: 3px; }
	.compact .sel-label { font-size: 12px; stroke-width: 3px; }
	.compact .watermark { letter-spacing: -1px; }
	@media (prefers-reduced-motion: reduce) {
		.bubble, .anchor { transition: none; }
	}
</style>
