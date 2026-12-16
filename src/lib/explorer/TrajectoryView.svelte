<script lang="ts">
	import * as d3 from 'd3';
	import { explorer } from './state.svelte';
	import type { Country, ExplorerData } from './types';
	import { money, signed, windowLabel } from './util';
	import { buildTrajectoryModel, COMPARE_COLORS, type Trajectory, type TrajectoryPoint } from './trajectories';

	let { data, active, onhover, compact = false, height }: {
		data: ExplorerData;
		active: (country: Country) => boolean;
		onhover: (country: Country | null, event?: MouseEvent, year?: number) => void;
		compact?: boolean;
		height?: number;
	} = $props();
	let width = $state(800);
	let showBackground = $state(false);
	let inspected = $state<{ name:string; point:TrajectoryPoint } | null>(null);
	let relative = $derived(explorer.relativeTrajectories);
	let model = $derived(buildTrajectoryModel(data));
	let comparison = $derived(model.trajectories.filter((t) => explorer.compared.includes(t.country.whrName))
		.sort((a, b) => explorer.compared.indexOf(a.country.whrName) - explorer.compared.indexOf(b.country.whrName)));
	const labelSpace = 27;
	let chartHeight = $derived(width < 520 ? 290 : Math.max(height ?? (compact ? 200 : 330), comparison.length * labelSpace + 63));
	let m = $derived({ t: 20, r: width < 520 ? 110 : 149, b: 43, l: 46 });
	let iw = $derived(Math.max(100, width - m.l - m.r));
	let ih = $derived(chartHeight - m.t - m.b);
	let relativePoints = $derived(model.trajectories.filter((t) => t.hasBaseline).flatMap((t) => t.points.filter((p): p is TrajectoryPoint => p !== null)));
	let relativeX = $derived([
		Math.floor(Math.min(-10, d3.min(relativePoints, (p) => p.gdpChange) ?? 0) / 20) * 20,
		Math.ceil(Math.max(10, d3.max(relativePoints, (p) => p.gdpChange) ?? 0) / 20) * 20
	]);
	let relativeY = $derived([
		Math.floor(Math.min(-0.5, d3.min(relativePoints, (p) => p.happinessChange) ?? 0) * 2) / 2,
		Math.ceil(Math.max(0.5, d3.max(relativePoints, (p) => p.happinessChange) ?? 0) * 2) / 2
	]);
	let x = $derived(relative ? d3.scaleLinear().domain(relativeX).range([0, iw]) : d3.scaleLog().domain([700, 170000]).range([0, iw]));
	let y = $derived(d3.scaleLinear().domain(relative ? relativeY : [1.2, 8.2]).range([ih, 0]));
	let xTicks = $derived(relative ? x.ticks(width < 600 ? 4 : 5) : width < 600 ? [1000, 10000, 100000] : [1000, 3000, 10000, 30000, 100000]);

	let emptyPins = $derived(comparison.filter((t) => !t.points.some((p) => p !== null)));
	let missingPins = $derived(comparison.filter((t) => relative && !t.hasBaseline && t.points.some((p) => p !== null)));
	let visiblePins = $derived(comparison.filter((t) => !relative || t.hasBaseline));
	let showAll = $derived(showBackground || !visiblePins.some(t=>t.points.some(Boolean)));
	let allVisible = $derived(model.trajectories.filter(t => (!relative || t.hasBaseline) &&
		(showAll || visiblePins.includes(t) || t.country.whrName===explorer.selected ||
		((explorer.cluster || explorer.region || Object.keys(explorer.brushes).length) && active(t.country))))
		.sort((a,b) => Number(visiblePins.includes(a)) - Number(visiblePins.includes(b))));
	const color = (t: Trajectory) => COMPARE_COLORS[explorer.compared.indexOf(t.country.whrName)] ?? '#087F8C';
	const px = (p: TrajectoryPoint) => x(relative ? p.gdpChange : p.gdp);
	const py = (p: TrajectoryPoint) => y(relative ? p.happinessChange : p.happiness);
	// A gap in the survey calendar must break the trajectory too.
	function withGaps(points: (TrajectoryPoint | null)[]) {
		return points.flatMap((p,i) => p && i && points[i-1] && p.year > points[i-1]!.year+1 ? [null,p] : [p]);
	}
	const path = (points: (TrajectoryPoint | null)[]) => d3.line<TrajectoryPoint | null>()
		.defined((p) => p !== null && (!relative || Number.isFinite(p.gdpChange)))
		.x((p) => px(p!)).y((p) => py(p!))(withGaps(points));
	const last = (t: Trajectory) => t.points.findLast((p) => p !== null);
	const first = (t: Trajectory) => t.points.find((p) => p !== null);
	let labels = $derived.by(() => {
		const entries = visiblePins.map((t) => ({ t, p: last(t), labelY: last(t) ? py(last(t)!) : 0 })).filter((d) => d.p);
		entries.sort((a, b) => a.labelY - b.labelY);
		for (let i = 0; i < entries.length; i++) entries[i].labelY = Math.max(9, entries[i].labelY, i ? entries[i - 1].labelY + labelSpace : 0);
		for (let i = entries.length - 1; i >= 0; i--) entries[i].labelY = Math.min(ih - 13, entries[i].labelY, i < entries.length - 1 ? entries[i + 1].labelY - labelSpace : ih);
		return entries;
	});
	let centers = $derived(model.clusters.flatMap(c => c.centroid));
	let smallX = $derived(d3.scaleLinear().domain(d3.extent(centers, p=>p.gdpChange) as [number,number]).range([5, 95]));
	let smallY = $derived(d3.scaleLinear().domain(d3.extent(centers, p=>p.happinessChange) as [number,number]).range([51, 3]));
	const miniPath = (points: (TrajectoryPoint | null)[]) => d3.line<TrajectoryPoint | null>()
		.defined((p) => p !== null).x((p) => smallX(p!.gdpChange)).y((p) => smallY(p!.happinessChange))(withGaps(points));
	function inspect(event: MouseEvent, t: Trajectory) {
		const [mx,my] = d3.pointer(event, event.currentTarget);
		const point = d3.least(t.points.filter((p):p is TrajectoryPoint=>p!==null),
			p=>Math.hypot(mx-px(p),my-py(p)));
		inspected = point ? { name:t.country.whrName, point } : null;
		onhover(t.country,event,point?.year);
	}
	function clearInspect() {
		inspected = null;
		onhover(null);
	}
	function addCountry(event: Event) {
		const select = event.currentTarget as HTMLSelectElement;
		if (select.value) explorer.toggleCompare(select.value);
		select.value = '';
	}
	function choose(country: Country) {
		explorer.selected = country.whrName;
		if (!explorer.compared.includes(country.whrName) && explorer.compared.length < 6) explorer.toggleCompare(country.whrName);
	}
</script>

<div class="trajectory" class:compact bind:clientWidth={width}>
	<div class="compare-toolbar">
		<div class="mode-switch" aria-label="Trajectory comparison scale">
			<button class:chosen={!relative} aria-pressed={!relative} onclick={() => (explorer.relativeTrajectories = false)}>Actual values</button>
			<button class:chosen={relative} aria-pressed={relative} onclick={() => (explorer.relativeTrajectories = true)}>Change since {model.years[0]}</button>
		</div>
		<label class="context-toggle"><input type="checkbox" checked={showAll} disabled={!visiblePins.some(t=>t.points.some(Boolean))} onchange={e=>showBackground=e.currentTarget.checked}/> All paths</label>
		<select aria-label="Add a country to compare" onchange={addCountry} disabled={explorer.compared.length >= 6}>
			<option value="">{explorer.compared.length >= 6 ? '6 countries pinned' : '+ Add country'}</option>
			{#each model.trajectories.filter((t) => !explorer.compared.includes(t.country.whrName)) as t (t.country.whrName)}
				<option value={t.country.whrName} disabled={!t.points.some((p) => p !== null)}>{t.country.name}{!t.points.some((p) => p !== null) ? ' · no paired data' : ''}</option>
			{/each}
		</select>
	</div>
	<div class="pin-row" aria-label="Compared countries">
		{#each comparison as t (t.country.whrName)}
			<div class="pin" class:tracking={explorer.hovered===t.country.whrName} style={`--pin-color:${color(t)}`} class:filtered={!active(t.country)}>
				<button class="pin-name" onmouseenter={()=>explorer.hovered=t.country.whrName} onmouseleave={clearInspect}
					onfocus={()=>explorer.hovered=t.country.whrName} onblur={clearInspect} onclick={() => (explorer.selected = t.country.whrName)} aria-label={`Inspect ${t.country.name}`}><span></span>{t.country.name}</button>
				<button class="remove" aria-label={`Remove ${t.country.name} from comparison`} onclick={() => explorer.toggleCompare(t.country.whrName)}>×</button>
			</div>
		{/each}
		{#if !comparison.length}<span class="empty-pins">Choose up to 6 countries to compare their paths.</span>{/if}
	</div>
	{#if emptyPins.length}<p class="missing-note">No paired GDP and happiness observations for {emptyPins.map((t) => t.country.name).join(', ')}; no trajectory can be drawn.</p>{/if}
	{#if missingPins.length}
		<p class="missing-note">No {model.years[0]} baseline for {missingPins.map((t) => t.country.name).join(', ')}. Use actual values to see available observations.</p>
	{/if}
	<svg class="main-chart" {width} height={chartHeight} role="img" aria-label={relative ? 'Compare country trajectories: change in happiness against percent change in GDP since the first survey window' : 'Compare country trajectories of happiness against GDP per capita, from first to latest observation'}>
		<g transform={`translate(${m.l},${m.t})`}>
			{#each y.ticks(5) as tick (tick)}
				<line class="grid-line" class:zero={relative && tick === 0} x1="0" x2={iw} y1={y(tick)} y2={y(tick)} />
				<text class="tick" x="-9" y={y(tick)} dy="0.32em" text-anchor="end">{relative && tick > 0 ? '+' : ''}{tick}</text>
			{/each}
			{#each xTicks as tick (tick)}
				<line class="grid-line" class:zero={relative && tick === 0} x1={x(tick)} x2={x(tick)} y1="0" y2={ih} />
				<text class="tick" x={x(tick)} y={ih + 18} text-anchor="middle">{relative ? `${tick > 0 ? '+' : ''}${tick}%` : money(tick)}</text>
			{/each}
			<text class="axis-label" x={iw / 2} y={ih + 37} text-anchor="middle">{relative ? 'Change in GDP per capita (%)' : 'GDP per capita (PPP · log scale)'}</text>
			<text class="axis-label" transform={`translate(-33,${ih / 2}) rotate(-90)`} text-anchor="middle">{relative ? 'Change in happiness' : 'Life evaluation (0–10)'}</text>
			<text class="chart-caption" x="0" y="-9">{model.years[0]} → {model.years.at(-1)} <tspan>· ○ first · ● latest · ring: {windowLabel(explorer.year)}</tspan></text>
			{#each allVisible as t (t.country.whrName)}
				<path class="context-path" class:pinned={visiblePins.includes(t)} class:off={!active(t.country)} class:hovered={explorer.hovered === t.country.whrName} class:focused={explorer.selected === t.country.whrName}
					d={path(t.points)} fill="none" stroke={explorer.cluster ? model.clusters.find((c) => c.id === model.membership.get(t.country.whrName))?.color ?? '#BCC9CF' : '#B8C9CC'}
					role="button" tabindex="-1" aria-label={`Compare ${t.country.name}`}
					onmouseenter={(event) => inspect(event,t)} onmousemove={(event) => inspect(event,t)} onmouseleave={clearInspect}
					onclick={() => choose(t.country)} onkeydown={(event) => event.key === 'Enter' && choose(t.country)}>

				</path>
			{/each}
			{#each visiblePins as t (t.country.whrName)}
				{@const start = first(t)}
				{@const end = last(t)}
				{@const now = t.points.find((p) => p?.year === explorer.year)}
				<g class="highlight" class:tracking={explorer.hovered===t.country.whrName} class:filtered={!active(t.country)}>
					<path class="pinned-path" d={path(t.points)} stroke={color(t)} fill="none" />
					{#each t.points.filter((p): p is TrajectoryPoint => p !== null) as p (p.year)}
						<circle cx={px(p)} cy={py(p)} r="1.6" fill={color(t)} />
					{/each}
					{#if start}<circle class="start-dot" cx={px(start)} cy={py(start)} r="3.6" stroke={color(t)} />{/if}
					{#if end}<circle cx={px(end)} cy={py(end)} r="3.9" fill={color(t)} stroke="white" stroke-width="1" />{/if}
					{#if now}<circle class="now-ring" cx={px(now)} cy={py(now)} r="6.1" fill="white" stroke={color(t)} /><circle cx={px(now)} cy={py(now)} r="3" fill={color(t)} />{/if}
				</g>
			{/each}
			{#if inspected && explorer.hovered===inspected.name}
				<circle class="hover-ring" cx={px(inspected.point)} cy={py(inspected.point)} r="7"/>
			{/if}
			{#each labels as { t, p, labelY } (t.country.whrName)}
				<g class:tracking={explorer.hovered===t.country.whrName} class:filtered={!active(t.country)}>
					<path class="label-leader" d={`M${px(p!)},${py(p!)} L${iw + 5},${labelY} H${iw + 10}`} stroke={color(t)} />
					<text class="direct-label" x={iw + 13} y={labelY - 2} fill={color(t)}><title>{t.country.name}</title>{t.country.name.length > (width < 520 ? 11 : 17) ? t.country.name.slice(0, width < 520 ? 10 : 16) + "…" : t.country.name}</text>
					<text class="end-value" x={iw + 13} y={labelY + 11}>{relative ? `${signed(p!.happinessChange, 2)} pts` : `${p!.happiness.toFixed(2)} · ${money(p!.gdp)}`}{p!.year !== model.years.at(-1) ? ` · ${p!.year}` : ''}</text>
				</g>
			{/each}
		</g>
	</svg>
	<div class="patterns-heading">
		<strong>Four patterns across countries</strong>
		<span>{model.groupedCount} grouped · {model.excludedCount} incomplete</span>
		{#if explorer.cluster}<button onclick={() => (explorer.cluster = null)}>Show all</button>{/if}
	</div>
	<div class="pattern-grid">
		{#each model.clusters as cluster (cluster.id)}
			<button class="pattern" title={`${cluster.label} · ${cluster.members.filter(t => t.points.at(-1)!.happinessChange>0).length} of ${cluster.members.length} countries became happier. Click to filter.`} class:chosen={explorer.cluster === cluster.id} class:muted={explorer.cluster !== null && explorer.cluster !== cluster.id}
				style={`--cluster-color:${cluster.color}`} aria-pressed={explorer.cluster === cluster.id}
				onclick={() => (explorer.cluster = explorer.cluster === cluster.id ? null : cluster.id)}
				aria-label={`${cluster.label}, ${cluster.members.length} countries. Median GDP change ${signed(cluster.medianGdp, 0)} percent, median happiness change ${signed(cluster.medianHappiness, 2)} points. Filter linked views.`}>
				<div class="pattern-title"><span>{cluster.label}</span><b>{cluster.members.length}</b></div>
				<div class="pattern-visual">
					<svg viewBox="0 0 100 56" role="img" aria-label="Group average path on common change scales">
						<line class="mini-zero" x1={smallX(0)} x2={smallX(0)} y1="3" y2="51" />
						<line class="mini-zero" x1="5" x2="95" y1={smallY(0)} y2={smallY(0)} />

						<path class="mini-mean" d={miniPath(cluster.centroid)} stroke={cluster.color} />
						<circle cx={smallX(0)} cy={smallY(0)} r="2" fill="white" stroke={cluster.color} />
						<circle cx={smallX(cluster.centroid.at(-1)!.gdpChange)} cy={smallY(cluster.centroid.at(-1)!.happinessChange)} r="2.5" fill={cluster.color} />
					</svg>
					<div class="pattern-metrics"><span>{signed(cluster.medianGdp, 0)}% <small>GDP</small></span><span>{signed(cluster.medianHappiness, 2)} <small>pts</small></span></div>
				</div>
				<div class="spread">Middle 50%: {signed(cluster.happinessIqr[0], 2)} to {signed(cluster.happinessIqr[1], 2)}</div>
			</button>
		{/each}
	</div>
	<details class="method">
		<summary>How are these patterns grouped? <span>Cards share scales · → GDP · ↑ happiness · bold = average</span></summary>
		<p>Years denote the ending year of each three-year happiness survey window. Exploratory k-means, k = 4, using all {model.years.length} observed survey windows ({model.years[0]}–{model.years.at(-1)}). Each country starts at zero: log GDP ratio and happiness-point change from {model.years[0]}. Each channel is divided by its pooled standard deviation so both contribute equally; each window has equal weight. We use 32 fixed-seed starts and retain the lowest squared error. Groups stay fixed when you filter or change the year.</p>
		<p>{model.groupedCount} countries have both measures at every window; {model.excludedCount} incomplete series are ungrouped. Missing windows break plotted lines; no values are imputed or extrapolated. Relative mode requires a {model.years[0]} baseline. Lines join observations, not annual estimates. Happiness windows overlap, so adjacent points are not independent observations.</p>
		<p>Names summarize each group’s median changes, while membership uses the full path. Card figures show median first-to-last changes. “Middle 50%” is the happiness-change interquartile range; GDP ranges are {model.clusters.map((c) => `${c.label}: ${signed(c.gdpIqr[0], 0)}% to ${signed(c.gdpIqr[1], 0)}%`).join('; ')}. Small multiples share scales; their bold paths are mean happiness change and geometric-mean GDP growth. These descriptive groups do not establish causation or statistical significance.</p>
	</details>
</div>

<style>
	.trajectory { min-width: 0; width: 100%; color: #183b42; }
	button, select { font: inherit; }
	button { cursor: pointer; }
	button:focus-visible, select:focus-visible, summary:focus-visible { outline: 2px solid #168f8b; outline-offset: 3px; }
	.compare-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
	.mode-switch { display: inline-flex; background: #f0f5f4; padding: 3px; border-radius: 8px; }
	.mode-switch button { border: 0; background: transparent; padding: 7px 11px; font-size: 13px; color: #6a7f81; font-weight: 600; border-radius: 5px; white-space: nowrap; }
	.mode-switch button.chosen { background: white; color: #136f72; box-shadow: 0 1px 4px #183b4212; }
	select { max-width: 160px; padding: 7px 9px; background: white; color: #426569; font-size: 13px; border: 1px solid #dce7e5; border-radius: 7px; }
	select:disabled { opacity: 0.55; }
	.pin-row { display: flex; align-items: center; flex-wrap: wrap; min-height: 26px; gap: 5px; padding: 3px 0 1px; }
	.pin { display: flex; align-items: center; border: 1px solid color-mix(in srgb, var(--pin-color) 25%, white); border-radius: 5px; background: color-mix(in srgb, var(--pin-color) 5%, white); }
	.pin.tracking {box-shadow:0 0 0 1px var(--pin-color)}
	.pin-name { display: flex; align-items: center; gap: 5px; border: 0; background: transparent; padding: 4px 2px 4px 7px; color: var(--pin-color); font-size: 12px; font-weight: 600; }
	.pin-name span { width: 6px; height: 6px; background: var(--pin-color); border-radius: 50%; }
	.remove { color: #879a9d; border: 0; background: transparent; font-size: 15px; line-height: 1; padding: 3px 6px; }
	.remove:hover { color: #183b42; }
	.empty-pins, .missing-note { font-size: 12px; color: #7b8e90; }
	.missing-note { margin: 2px 0 7px; }
	.main-chart { display: block; max-width: 100%; overflow: visible; font-family: inherit; }
	.grid-line { stroke: #eef2f3; stroke-width: 1; }
	.grid-line.zero { stroke: #cbd9dc; stroke-dasharray: 3 3; }
	.tick { fill: #607780; font-size: 12px; }
	.axis-label { fill: #5e777d; font-size: 12px; }
	.chart-caption { fill: #48696f; font-size: 12px; font-weight: 600; }
	.chart-caption tspan { fill: #8a9b9e; font-weight: 400; }
	.context-path { stroke-width: 1; opacity: 0.19; cursor: pointer; pointer-events: stroke; }
	.context-toggle {display:inline-flex;align-items:center;gap:5px;font-size:13px;color:#365965;cursor:pointer}
	.context-toggle input {accent-color:#087f78}
	.hover-ring {fill:none;stroke:#123c48;stroke-width:2;pointer-events:none}
	.compare-toolbar {flex-wrap:wrap}
	.context-path.focused { opacity: 0.9; stroke: #244857; stroke-width: 2; }
	.context-path.off { opacity: 0.065; }
	.context-path.hovered { opacity: 1; stroke: #1f5d66; stroke-width: 2.2; }
	.context-path.pinned {stroke-width:12;stroke:transparent}
	.pinned-path { stroke-width: 2.2; stroke-linejoin: round; stroke-linecap: round; }
	.highlight, .label-leader { pointer-events: none; }
	.highlight.tracking .pinned-path { stroke-width: 3.8; }
	.highlight.tracking {opacity:1}
	.filtered { opacity: 0.3; }
	.start-dot { fill: white; stroke-width: 1.6; }
	.now-ring { stroke-width: 1.6; }
	.label-leader { stroke-width: 0.7; fill: none; opacity: 0.65; }
	.direct-label { font-size: 13px; font-weight: 700; paint-order: stroke; stroke: white; stroke-width: 3px; }
	.tracking .label-leader {stroke-width:1.8;opacity:1}
	.tracking .end-value {font-weight:700}
	.end-value { fill: #607780; font-size: 12px; }
	.patterns-heading { display: flex; align-items: baseline; gap: 9px; margin: 2px 0 6px; }
	.patterns-heading strong { font-size: 13px; font-weight: 650; }
	.patterns-heading span { margin-left: auto; font-size: 12px; color: #829396; }
	.patterns-heading button { background: transparent; border: 0; padding: 0; color: #168f8b; font-size: 12px; }
	.pattern-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%,148px),1fr)); gap: 8px; }
	.pattern { text-align: left; background: #fbfcfc; border: 1px solid #e4eceb; border-top: 2px solid color-mix(in srgb, var(--cluster-color) 50%, white); border-radius: 7px; padding: 7px; min-width: 0; transition: background 150ms, opacity 150ms, border-color 150ms; }
	.pattern:hover, .pattern.chosen { border-color: var(--cluster-color); background: color-mix(in srgb, var(--cluster-color) 5%, white); }
	.pattern.muted { opacity: 0.45; }
	.pattern-title { display: flex; gap: 6px; align-items: flex-start; min-height: 28px; }
	.pattern-title span { font-size: 13px; font-weight: 650; line-height: 1.25; color: #3c5961; }
	.pattern-title b { font-size: 14px; font-weight: 650; color: var(--cluster-color); margin-left: auto; }
	.pattern-visual { display: flex; align-items: center; gap: 3px; margin-top: 2px; }
	.pattern-visual svg { flex:1; min-width:0; width: 50%; height: 44px; overflow: visible; }
	.mini-zero { stroke: #dfe7e8; stroke-width: 0.7; }

	.mini-mean { fill: none; stroke-width: 1.6; stroke-linejoin: round; }
	.pattern-metrics { display: flex; flex-direction: column; font-size: 12px; color: #3a565d; white-space: nowrap; gap: 5px; }
	.pattern-metrics small { font-size: 11px; color: #526775; }
	.spread { font-size: 12px; color: #607780; white-space: normal; border-top: 1px solid #e9eeef; padding-top: 5px; margin-top: 3px; }
	.method { margin-top: 8px; font-size: 12px; color: #768e93; }
	.method summary { cursor: pointer; }
	.method summary span { float: right; color: #607780; font-size: 12px; }
	.method p { font-size: 14px; line-height: 1.6; margin: 7px 0; max-width: 900px; }
	@media (min-width:901px) and (max-height:790px) {
		.compact .pattern-visual svg {height:35px}
		.compact .pattern {padding:5px}
		.compact .spread {padding-top:3px}
		.compact .method {margin-top:5px}
	}
	@media (max-width: 700px) {
		.pattern-grid { gap: 5px; }
		.pattern { padding: 6px; }
		.pattern-metrics { font-size: 12px; }
		.pattern-metrics small { display: none; }
		.spread { font-size: 12px; white-space: normal; }
		.compare-toolbar { gap: 5px; }
	}
	@media (max-width: 520px) {
		.pattern-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
		.pattern-title { min-height: 15px; }
		.mode-switch button { padding: 7px; font-size: 12px; }
		select { max-width: 120px; font-size: 12px; }
		.method summary span { display: none; }
		.patterns-heading span { font-size: 12px; }
		.patterns-heading strong { font-size: 12px; }
		.direct-label { font-size: 13px; }
	}
</style>
