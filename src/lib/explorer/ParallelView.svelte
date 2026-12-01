<script lang="ts">
	import * as d3 from 'd3';
	import { explorer } from './state.svelte';
	import type { Axis, Country, ExplorerData } from './types';
	import { AXES, colorOf, valueOf } from './util';

	let {
		data,
		active,
		onhover,
		height = 400
	}: {
		data: ExplorerData;
		active: (c: Country) => boolean;
		onhover: (c: Country | null, ev?: MouseEvent) => void;
		height?: number;
	} = $props();

	const m = { t: 62, r: 44, b: 14, l: 50 };
	let width = $state(900);
	let iw = $derived(Math.max(300, width - m.l - m.r));
	let ih = $derived(height - m.t - m.b);

	const profiled = $derived(data.countries.filter((c) => c.avg));
	let xPos = $derived(d3.scalePoint<string>().domain(AXES.map((a) => a.key)).range([0, iw]));

	// one vertical scale per axis, fitted to the data
	let scales = $derived(
		Object.fromEntries(
			AXES.map((a) => {
				const vals = profiled.map((c) => valueOf(c, a.key)).filter((v): v is number => v != null);
				const ext = d3.extent(vals) as [number, number];
				const s = a.log
					? d3.scaleLog().domain([ext[0] * 0.9, ext[1] * 1.1]).range([ih, 0])
					: d3.scaleLinear().domain(ext).range([ih, 0]).nice();
				return [a.key, s];
			})
		) as Record<string, d3.ScaleLinear<number, number> | d3.ScaleLogarithmic<number, number>>
	);

	const pathOf = (c: Country) =>
		d3
			.line<Axis>()
			.defined((a) => valueOf(c, a.key) != null)
			.x((a) => xPos(a.key)!)
			.y((a) => scales[a.key](valueOf(c, a.key)!))(AXES) ?? '';

	let ordered = $derived([...profiled].sort((a, b) => Number(active(a)) - Number(active(b))));
	let selected = $derived(profiled.find((c) => c.whrName === explorer.selected) ?? null);
	let hovered = $derived(profiled.find((c) => c.whrName === explorer.hovered) ?? null);

	const ticksFor = (a: Axis) => {
		const s = scales[a.key];
		const t = s.ticks(a.log ? 3 : 4);
		return a.log ? t.filter((v) => [0.1, 1, 10, 100, 1000, 10000, 100000].includes(v) || t.length <= 4) : t;
	};

	type BrushParams = { key: string; h: number; range?: [number, number]; scale: d3.ScaleLinear<number, number> | d3.ScaleLogarithmic<number, number> };
	function brush(node: SVGGElement, params: BrushParams) {
		let current = params;
		const b = d3.brushY().on('brush end', (ev: d3.D3BrushEvent<unknown>) => {
			if (!ev.sourceEvent) return;
			const sel = ev.selection as [number, number] | null;
			if (!sel) return explorer.removeFilter(current.key);
			explorer.brushes = { ...explorer.brushes, [current.key]: [current.scale.invert(sel[1]), current.scale.invert(sel[0])] };
		});
		function sync(next: BrushParams) {
			current = next;
			b.extent([[-14, 0], [14, next.h]]);
			d3.select(node).call(b);
			const clamp = (v: number) => Math.max(0, Math.min(next.h, v));
			const pixels: [number, number] | null = next.range ? [clamp(next.scale(next.range[1])), clamp(next.scale(next.range[0]))] : null;
			const previous = d3.brushSelection(node) as [number, number] | null;
			if ((!pixels && previous) || (pixels && (!previous || pixels.some((v, i) => Math.abs(v - previous[i]) > 0.1)))) {
				d3.select(node).call(b.move, pixels);
			}
		}
		sync(params);
		return { update: sync, destroy() { d3.select(node).on('.brush', null); } };
	}

</script>

<div class="wrap" bind:clientWidth={width}>
	<svg {width} {height} role="img" aria-label="Parallel coordinates: one line per country across ten attributes, 2019 to 2025 averages">
		<defs>
			<filter id="pc-glow" x="-5%" y="-20%" width="110%" height="140%">
				<feDropShadow dx="0" dy="2" stdDeviation="2.5" flood-color="#0F172A" flood-opacity="0.3" />
			</filter>
		</defs>
		<g transform={`translate(${m.l},${m.t})`}>
			<g>
				{#each ordered as c (c.whrName)}
					{@const on = active(c)}
					<path
						d={pathOf(c)}
						class="line"
						class:off={!on}
						stroke={on ? colorOf(c) : '#CBD3DE'}
						data-country={c.whrName}
						role="presentation"
						onmouseenter={(ev) => onhover(c, ev)}
						onmousemove={(ev) => onhover(c, ev)}
						onmouseleave={() => onhover(null)}
						onclick={() => (explorer.selected = explorer.selected === c.whrName ? null : c.whrName)}
					/>
				{/each}
				{#if hovered && hovered !== selected}<path d={pathOf(hovered)} class="line-hov" />{/if}
				{#if selected}<path d={pathOf(selected)} class="line-sel" />{/if}
			</g>

			{#each AXES as a (a.key)}
				{@const s = scales[a.key]}
				{@const lines = a.label.split('\n')}
				<g transform={`translate(${xPos(a.key)},0)`}>
					<line class="axis" y1="0" y2={ih} />
					{#each ticksFor(a) as t (t)}
						<line class="tickmark" x1="-4" x2="0" y1={s(t)} y2={s(t)} />
						<text class="tick" x="-7" y={s(t)} dy="0.32em" text-anchor="end">{a.format(t)}</text>
					{/each}
					<text class="axis-name" class:filtered={!!explorer.brushes[a.key]} y={lines.length > 1 ? -44 : -28} text-anchor="middle">
						{#each lines as ln, i (i)}<tspan x="0" dy={i ? 16 : 0}>{ln}</tspan>{/each}
					</text>
					<text class="axis-src" y="-11" text-anchor="middle">{a.source}</text>
					<g class="brush" use:brush={{ key: a.key, h: ih, range: explorer.brushes[a.key], scale: s }}></g>
				</g>
			{/each}
		</g>
	</svg>
</div>

<style>
	.wrap { width: 100%; }
	svg { display: block; overflow: visible; font-family: Arial, Helvetica, sans-serif; }
	.line { fill: none; stroke-width: 1.3; opacity: 0.45; cursor: pointer; mix-blend-mode: multiply; transition: opacity 250ms; }
	.line.off { opacity: 0.35; stroke-width: 1; mix-blend-mode: normal; }
	.line-hov { fill: none; stroke: #0F172A; stroke-width: 2.2; pointer-events: none; }
	.line-sel { fill: none; stroke: #0F172A; stroke-width: 3.2; pointer-events: none; filter: url(#pc-glow); }
	.axis { stroke: #AEB8C6; stroke-width: 1; }
	.tickmark { stroke: #AEB8C6; }
	.tick { fill: #64748B; font-size: 12.5px; paint-order: stroke; stroke: #FFFFFF; stroke-width: 3.5px; }
	.axis-name { fill: #0F172A; font-size: 14.5px; font-weight: 700; }
	.axis-name.filtered { text-decoration: underline; text-decoration-thickness: 2px; }
	.axis-src { fill: #64748B; font-size: 12.5px; }
	.brush :global(.selection) { fill: #0F172A; fill-opacity: 0.08; stroke: #0F172A; stroke-opacity: 0.85; stroke-width: 1.4; }
	.brush :global(.overlay) { cursor: ns-resize; }
</style>
