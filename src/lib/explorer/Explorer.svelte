<script lang="ts">
	import { onMount, onDestroy, untrack } from 'svelte';
	import { asset } from '$app/paths';
	import { page } from '$app/state';
	import { explorer } from './state.svelte';
	import type { Country, ExplorerData, World } from './types';
	import { AXES, axisName, money, pointAt, valueOf, windowLabel } from './util';
	import GlobeMap from './GlobeMap.svelte';
	import ScatterView from './ScatterView.svelte';
	import ParallelView from './ParallelView.svelte';
	import ChangeView from './ChangeView.svelte';
	import CountryPanel from './CountryPanel.svelte';
	import Icon from './Icon.svelte';
	import TrajectoryView from './TrajectoryView.svelte';
	import FactorGlyphs from './FactorGlyphs.svelte';
	import { buildTrajectoryModel } from './trajectories';

	let data = $state<ExplorerData | null>(null);
	let world = $state<World | null>(null);
	let error = $state('');
	let tip = $state<{ c: Country; x: number; y: number; year?: number } | null>(null);
	let root: HTMLElement;
	let search = $state('');
	let view = $state<'overview' | 'trajectories' | 'measures' | 'regions'>('overview');
	let rail = $state<'glyphs' | 'country'>('glyphs');
	let panelHeight = $state(500);
	let help = $state(false);
	let copied = $state(false);
	let copyError = $state(false);
	let model = $derived(data ? buildTrajectoryModel(data) : null);
	let selected = $derived(data?.countries.find(c => c.whrName === explorer.selected));
	let selectedPoint = $derived(selected ? pointAt(selected, explorer.year) : undefined);
	const tabs = [
		{ id: 'overview', label: 'Linked overview' },
		{ id: 'trajectories', label: 'Compare trajectories' },
		{ id: 'measures', label: 'Ten measures' },
		{ id: 'regions', label: 'Regional change' }
	] as const;
	onDestroy(() => { stop(); explorer.hovered = null; });

	onMount(async () => {
		try {
			const [a, b] = await Promise.all([fetch(asset('data/explorer.json')), fetch(asset('data/world.json'))]);
			if (!a.ok || !b.ok) throw new Error('The data could not be loaded.');
			data = await a.json();
			world = await b.json();
		} catch (e) {
			error = e instanceof Error ? e.message : 'The data could not be loaded.';
		}
	});

	$effect(() => {
		const query = page.url.search;
		if (data) untrack(() => applyUrlState(new URLSearchParams(query)));
	});

	/** Deep links for demos: ?country=India&year=2015&scale=linear&map=gdp&region=South%20Asia&filter=c_social:1.2:1.75 */
	function applyUrlState(q: URLSearchParams) {
		if (!data || !q.size) return;
		stop();
		explorer.clearFilters();
		explorer.selected = null;
		explorer.logX = true;
		explorer.mapMetric = 'ladder';
		explorer.mapMode = 'globe';
		explorer.year = data.years.at(-1)!;
		explorer.compared = ['China', 'India', 'Costa Rica'];
		view = 'overview';
		rail = q.get('panel') === 'country' ? 'country' : 'glyphs';
		explorer.relativeTrajectories = q.get('basis') === 'change';
		const tab = q.get('view');
		if (tabs.some(t => t.id === tab)) view = tab as typeof view;
		const compare = q.get('compare');
		if (compare !== null) explorer.compared = [...new Set(compare.split('|'))].filter(n => data!.countries.some(c => c.whrName === n)).slice(0, 6);
		const cluster = q.get('cluster');
		if (cluster && buildTrajectoryModel(data).clusters.some(c => c.id === cluster)) explorer.cluster = cluster;
		const name = q.get('country')?.toLowerCase();
		const hit = name ? data.countries.find((c) => c.name.toLowerCase() === name || c.whrName.toLowerCase() === name) : null;
		if (hit) explorer.selected = hit.whrName;
		const y = Number(q.get('year'));
		if (data.years.includes(y)) explorer.year = y;
		if (q.get('scale') === 'linear') explorer.logX = false;
		if (q.get('map') === 'gdp') explorer.mapMetric = 'gdp';
		if (q.get('projection') === 'flat') explorer.mapMode = 'flat';
		const reg = q.get('region');
		if (reg && data.regions.includes(reg)) explorer.region = reg;
		for (const f of q.getAll('filter')) {
			const [key, lo, hi] = f.split(':');
			if (AXES.some((a) => a.key === key) && Number.isFinite(+lo) && Number.isFinite(+hi) && +lo <= +hi)
				explorer.brushes = { ...explorer.brushes, [key]: [+lo, +hi] };
		}
	}

	// a country stays highlighted when it is inside every filter and in the highlighted region
	const active = (c: Country) => {
		if (explorer.region != null && c.region !== explorer.region) return false;
		if (explorer.cluster && model?.membership.get(c.whrName) !== explorer.cluster) return false;
		for (const [key, [lo, hi]] of Object.entries(explorer.brushes)) {
			const v = valueOf(c, key as (typeof AXES)[number]['key']);
			if (v == null || v < lo || v > hi) return false;
		}
		return true;
	};
	let filters = $derived(
		Object.entries(explorer.brushes).map(([key, [lo, hi]]) => {
			const a = AXES.find((x) => x.key === key)!;
			return { key, text: `${axisName(a)} ${a.format(lo)}–${a.format(hi)}` };
		})
	);
	let nActive = $derived(data ? data.countries.filter(active).length : 0);
	let filtering = $derived(filters.length > 0 || explorer.region != null || explorer.cluster != null);

	function onhover(c: Country | null, ev?: MouseEvent, year?: number) {
		explorer.hovered = c?.whrName ?? null;
		if (!c || !ev || !root) return (tip = null);
		tip = { c, year, x: Math.max(8, Math.min(ev.clientX + 16, window.innerWidth - 286)), y: Math.max(8, Math.min(ev.clientY + 16, window.innerHeight - 190)) };
	}
	let tipPoint = $derived(tip ? pointAt(tip.c, tip.year ?? explorer.year) : undefined);

	// play through the survey windows
	let yearIdx = $derived(data ? data.years.indexOf(explorer.year) : 0);
	let timer: ReturnType<typeof setInterval> | undefined;
	function togglePlay() {
		if (!data) return;
		if (explorer.playing) return stop();
		const ys = data.years;
		if (explorer.year === ys[ys.length - 1]) explorer.year = ys[0];
		explorer.playing = true;
		timer = setInterval(() => {
			const i = ys.indexOf(explorer.year);
			if (i >= ys.length - 1) return stop();
			explorer.year = ys[i + 1];
		}, 900);
	}
	function stop() {
		explorer.playing = false;
		clearInterval(timer);
	}

	function pick() {
		const hit = data?.countries.find((c) => c.name.toLowerCase() === search.trim().toLowerCase());
		if (hit) {
			explorer.selected = hit.whrName;
			search = '';
		}
	}

	async function shareView() {
		const q = new URLSearchParams();
		q.set('view', view);
		if (rail === 'country') q.set('panel', 'country');
		if (explorer.relativeTrajectories) q.set('basis', 'change');
		q.set('year', String(explorer.year));
		q.set('compare', explorer.compared.join('|'));
		if (explorer.selected) q.set('country', explorer.selected);
		if (explorer.region) q.set('region', explorer.region);
		if (explorer.cluster) q.set('cluster', explorer.cluster);
		if (!explorer.logX) q.set('scale', 'linear');
		if (explorer.mapMetric === 'gdp') q.set('map', 'gdp');
		if (explorer.mapMode === 'flat') q.set('projection', 'flat');
		for (const [k, v] of Object.entries(explorer.brushes)) q.append('filter', `${k}:${v[0]}:${v[1]}`);
		try {
			await navigator.clipboard.writeText(`${location.origin}${location.pathname}?${q}`);
			copied = true; copyError = false;
			setTimeout(() => copied = false, 2000);
		} catch { copyError = true; }
	}
</script>

<main class="page explorer-root" bind:this={root}>
	<header class="hero">
		<div><p class="eyebrow">DIRECT LABELS · THE EXPLORER</p>
		<h1>Does money buy <span>more happiness?</span></h1>
		<p class="subtitle">A closer look at poorer and richer countries. <b>167 countries</b> · 2011–2025</p></div>
		<div class="hero-actions"><button class="quiet" onclick={() => help = !help} aria-expanded={help}>How to explore</button><button class="quiet" disabled={!data} onclick={shareView}>{copyError ? 'Copy unavailable' : copied ? 'Link copied' : 'Copy view link'}</button></div>
	</header>
	{#if help}
		<div class="help"><b>One selection, every view.</b> Click a country in any chart, then add it to your comparison (up to six). Switch to Compare trajectories to find shared paths; select a cluster to highlight its members everywhere. Drag an axis in Ten measures to filter. The year slider updates the overview and the current markers on trajectories. Glyphs summarize fixed 2019–25 factor averages.</div>
	{/if}
	{#if error}<p role="alert" class="status">{error}</p>
	{:else if !data || !world}<p class="status">Loading country histories…</p>
	{:else}
		<div class="toolbar">
			<button class="play" onclick={togglePlay} aria-label={explorer.playing ? 'Pause' : 'Play through the years'}><Icon name="play" size={16} />{explorer.playing ? 'Pause' : 'Play'}</button>
			<label class="year"><b>{windowLabel(explorer.year)}</b><input type="range" min="0" max={data.years.length - 1} step="1" value={yearIdx} aria-label="Survey years" oninput={(e) => { stop(); explorer.year = data!.years[+e.currentTarget.value]; }} /></label>
			<select bind:value={explorer.region} aria-label="Highlight a region"><option value={null}>All regions</option>{#each data.regions as r}<option value={r}>{r}</option>{/each}</select>
			<input class="search" list="country-list" placeholder="Find a country…" bind:value={search} onchange={pick} onkeydown={e => { if(e.key === 'Enter') pick(); }} aria-label="Find a country" />
			<datalist id="country-list">{#each data.countries as c}<option value={c.name}></option>{/each}</datalist>
		</div>
		<div class="selection-strip" aria-live="polite">
			<span class="focus-label">FOCUS</span>
			{#if selected}
				<button class="focus-country" onclick={() => rail = 'country'}>{selected.name} <span>{selectedPoint ? selectedPoint.ladder.toFixed(2) + ' / 10' : 'No survey this window'}</span></button>
				<button class="add" disabled={!explorer.compared.includes(selected.whrName) && explorer.compared.length >= 6} onclick={() => explorer.toggleCompare(selected!.whrName)}>{explorer.compared.includes(selected.whrName) ? 'Remove from comparison' : explorer.compared.length >= 6 ? 'Comparison full (6/6)' : '+ Add to comparison'}</button>
				<button class="clear-focus" aria-label="Clear focused country" onclick={() => explorer.selected = null}>×</button>
			{:else}<span class="focus-hint">Click a country in any chart to inspect it</span>{/if}
			<span class="linked"><span></span>All views linked</span>
			{#if filtering}<button class="filter-summary" onclick={() => explorer.clearFilters()}>Clear filters · {nActive}/{data.countries.length} match</button>{/if}
		</div>
		{#if filtering}
			<div class="filter-chips">{#if explorer.region}<button onclick={() => explorer.region = null}>{explorer.region} ×</button>{/if}{#if explorer.cluster}<button onclick={() => explorer.cluster = null}>{model?.clusters.find(c => c.id === explorer.cluster)?.label ?? 'Trajectory cluster'} ×</button>{/if}{#each filters as f}<button onclick={() => explorer.removeFilter(f.key)}>{f.text} ×</button>{/each}</div>
		{/if}
		<div class="workspace">
			<section class="analysis" aria-label="Linked visualizations">
				<nav class="view-tabs" aria-label="Analysis view">{#each tabs as t}<button class:active={view === t.id} aria-pressed={view === t.id} onclick={() => {view = t.id; onhover(null);}}>{t.label}{#if t.id === 'trajectories'}<span class="new">NEW</span>{/if}</button>{/each}</nav>
				<div class="canvas" bind:clientHeight={panelHeight}>
					{#if view === 'overview'}
						<div class="overview">
							<section class="overview-chart map-card"><div class="chart-heading"><span class="section-kicker">THE WORLD</span><h2>Where lives are rated highest</h2></div>
								<div class="chart-options"><div class="seg" role="group" aria-label="Map shape"><button class:on={explorer.mapMode === 'globe'} onclick={() => explorer.mapMode = 'globe'}>Globe</button><button class:on={explorer.mapMode === 'flat'} onclick={() => explorer.mapMode = 'flat'}>Flat</button></div><div class="seg" role="group" aria-label="Color the map by"><button class:on={explorer.mapMetric === 'ladder'} onclick={() => explorer.mapMetric = 'ladder'}>Happiness</button><button class:on={explorer.mapMetric === 'gdp'} onclick={() => explorer.mapMetric = 'gdp'}>Income</button></div></div>
								<GlobeMap {data} {world} {active} {onhover} compact height={Math.max(160, Math.min(390, panelHeight - 220))} />
								<p class="chart-note">Drag to rotate or pan. Select a country to see its profile beside the charts.</p>
							</section>
							<section class="overview-chart"><div class="chart-heading"><span class="section-kicker">THE RELATIONSHIP</span><h2>Richer countries, happier lives?</h2></div><div class="chart-options"><div class="seg" role="group" aria-label="GDP axis"><button class:on={explorer.logX} onclick={() => explorer.logX = true}>Log scale</button><button class:on={!explorer.logX} onclick={() => explorer.logX = false}>Dollars</button></div><span class="small">Bubble area = population</span></div>
								<ScatterView {data} {active} {onhover} compact height={Math.max(220, Math.min(440, panelHeight - 160))} />
								<p class="chart-note">The pooled 2019–25 fit associates each doubling of income with <b>+0.54</b> life-evaluation points. Association does not establish causation.</p>
							</section>
						</div>
						<div class="story-callout"><div><b>Getting richer is not the same as getting happier.</b><p>45 of the 122 countries that grew from 2011–14 to 2023–25 became less happy. Compare the paths behind that difference.</p></div><button onclick={() => view = 'trajectories'}>Explore trajectories</button></div>
					{:else if view === 'trajectories'}
						<TrajectoryView {data} {active} {onhover} compact height={Math.max(175, Math.min(300, panelHeight - 257))} />
					{:else if view === 'measures'}
						<div class="chart-heading"><span class="section-kicker">BEYOND INCOME</span><h2>Ten measures, one line per country</h2><p class="chart-note">Drag vertically along any axis to filter. The factor glyphs stay in view as your selection changes.</p></div>
						<div class="parallel-scroll"><div class="parallel-inner"><ParallelView {data} {active} {onhover} height={Math.max(290, Math.min(470, panelHeight - 150))} /></div></div>
						<p class="chart-note">2019–25 country averages. Blue = poorer half; orange = richer half by income. Filters intersect; missing values do not match an active filter.</p>
					{:else}
						<div class="chart-heading"><span class="section-kicker">PATTERNS BY REGION</span><h2>Growth does not tell the whole story</h2><p class="chart-note">Select a region to highlight its countries in every view. Charts compare 2011–14 with 2023–25.</p></div><ChangeView {data} {active} {onhover} />
					{/if}
				</div>
			</section>
			<aside class="evidence" aria-label="Linked country evidence">
				<div class="rail-tabs"><button class:active={rail === 'glyphs'} onclick={() => rail = 'glyphs'} aria-pressed={rail === 'glyphs'}>Factor glyphs <span>{explorer.compared.length}</span></button><button class:active={rail === 'country'} onclick={() => rail = 'country'} aria-pressed={rail === 'country'}>Country details</button></div>
				<div class="rail-content">{#if rail === 'glyphs'}<FactorGlyphs {data} {active} />{:else}<CountryPanel {data} />{/if}</div>
			</aside>
		</div>
		<footer><span>World Happiness Report 2026 · World Bank WDI · Natural Earth</span><span>Direct Labels · CSCI 5609</span></footer>
		{#if tip}
			<div class="tip" role="tooltip" style="left:{tip.x}px; top:{tip.y}px"><p class="tip-name">{tip.c.name}</p>{#if tipPoint}<p><b>{tipPoint.ladder.toFixed(2)}</b> life evaluation · {windowLabel(tipPoint.y)}</p>{#if tipPoint.gdp}<p>GDP per capita <b>{money(tipPoint.gdp)}</b></p>{/if}{:else}<p>No survey in {windowLabel(explorer.year)}</p>{/if}<p class="muted">{tip.c.region}</p></div>
		{/if}
	{/if}
</main>

<style>
	:global(body:has(.explorer-root)) { margin:0; background: radial-gradient(ellipse at 0 0, #eaf1ff, transparent 55%),radial-gradient(ellipse at 100% 0,#e8f7f2,transparent 50%),#f5f7fb; }
	.page { --ink:#102443; --muted:#5a6d85; --line:#e1e8f0; box-sizing:border-box; color:var(--ink); font-family:Arial,Helvetica,sans-serif; padding:22px 28px 10px; max-width:1900px; margin:auto; display:flex; flex-direction:column; height:calc(100dvh - 51px); min-height:620px; }
	button,select,input {font:inherit;} button {cursor:pointer;} button:disabled {cursor:default; opacity:.55;} button:focus-visible,input:focus-visible,select:focus-visible {outline:3px solid #3b7bf6; outline-offset:3px;} button {transition:background .16s,border-color .16s;}
	.hero {display:flex; justify-content:space-between; align-items:center; gap:16px; margin-bottom:18px;} .eyebrow{margin:0 0 7px; font-size:11px; font-weight:700; letter-spacing:2px; color:#52708d;} h1 {font-size:clamp(24px,2.5vw,36px); line-height:1.15; letter-spacing:-1px; margin:0;} h1 span {background:linear-gradient(90deg,#2878dc,#119982); background-clip:text; color:transparent;} .subtitle {margin:8px 0 0; font-size:14px; color:var(--muted);} .subtitle b {font-weight:400; color:#284564;} .hero-actions {display:flex; gap:8px;} .quiet {border:1px solid #cfdae8; border-radius:8px; background:#ffffffa6; color:#34516b; padding:8px 10px; font-size:13px; white-space:nowrap;}
	.toolbar {display:flex; align-items:center; flex-wrap:wrap; gap:12px; border:1px solid #dce6ef; border-radius:12px 12px 0 0; background:#fff; padding:10px 14px; font-size:14px;}
	.play {border:0; padding:9px 16px; background:#0d867e; border-radius:8px; color:#fff; font-weight:700; display:flex; align-items:center; gap:7px;} .year {display:flex; align-items:center; gap:16px; flex:1; min-width:220px;} .year b {white-space:nowrap; flex-shrink:0; font-size:18px; font-variant-numeric:tabular-nums;} .year input {width:100%; min-width:60px; accent-color:#0d9387; cursor:pointer;} select,.search {border:1px solid #d9e2ed; border-radius:7px; background:#f8fafc; padding:8px 10px; color:#334966; min-width:0;} select {max-width:240px;} .search {width:175px;}
	.selection-strip {display:flex; align-items:center; gap:10px; padding:8px 14px; min-height:26px; background:#f4f8fc; border:1px solid #dce6ef; border-top:0; border-radius:0 0 12px 12px; font-size:13px;} .focus-label {font-size:10px; font-weight:700; letter-spacing:1.5px; color:#67829d;} .focus-hint {color:#5b728a;} .focus-country {border:0; background:none; color:var(--ink); font-weight:700; padding:0;} .focus-country span{font-weight:400; margin-left:7px; color:#547089;} .add {background:#fff; border:1px solid #b7d8d3; color:#087a71; border-radius:6px; padding:5px 9px; font-size:12px;} .clear-focus {border:0; background:none; color:#718297; font-size:18px; padding:0 3px;} .linked {margin-left:auto; display:flex; align-items:center; gap:5px; color:#497267; font-size:12px; white-space:nowrap;} .linked span {width:6px; height:6px; border-radius:50%; background:#1a9985;} .filter-summary{border:0;background:none;color:#176d9c;text-decoration:underline;font-size:12px;} .filter-chips{display:flex;flex-wrap:wrap;gap:6px;padding:8px 0 0;}.filter-chips button{background:#edf5ff;border:1px solid #bacee4;border-radius:5px;color:#275580;font-size:12px;padding:4px 8px;}
	.workspace {display:grid; grid-template-columns:minmax(0,1fr) 326px; gap:16px; flex:1; min-height:0; margin-top:16px;}
	.analysis,.evidence {min-height:0; min-width:0; display:flex;flex-direction:column; border:1px solid #dce5ef; border-radius:14px;background:#fff;box-shadow:0 8px 28px #264b7010;overflow:hidden;}
	.view-tabs,.rail-tabs {display:flex;flex-shrink:0;align-items:center; border-bottom:1px solid var(--line); padding:0 16px; background:#fbfcff;min-height:48px;gap:18px;}
	.view-tabs button,.rail-tabs button {align-self:stretch;border:0;border-bottom:3px solid transparent;background:none;color:#64758b;font-weight:600;font-size:13px;padding:0 2px;white-space:nowrap;}.view-tabs button.active,.rail-tabs button.active{border-bottom-color:#159b8e;color:#102d4e;}.new {font-size:8px;font-weight:700;letter-spacing:.5px;padding:3px 4px;margin-left:6px;background:#e0f4ed;color:#10795e;border-radius:3px;vertical-align:1px;}.rail-tabs{gap:20px;}.rail-tabs span{font-size:11px;border-radius:20px;background:#e2edf3;padding:2px 5px;margin-left:4px;}
	.canvas {overflow:auto; padding:18px; flex:1;min-height:0;scrollbar-width:thin;} .rail-content{padding:16px;overflow:auto;flex:1;min-height:0;scrollbar-width:thin;}.overview{display:grid;grid-template-columns:1fr 1.13fr;gap:24px;}.overview-chart{min-width:0;}.map-card{border-right:1px solid #e9eef4;padding-right:20px;} .section-kicker{font-size:10px;letter-spacing:1.7px;font-weight:700;color:#537794;} h2{font-size:19px;line-height:1.25;letter-spacing:-.3px;margin:7px 0 10px;}.chart-options{display:flex;align-items:center;gap:8px;justify-content:space-between;flex-wrap:wrap;min-height:34px;margin-bottom:8px;}.seg{display:flex;background:#eef3f8;border:1px solid #e5ebf2;border-radius:7px;padding:2px;}.seg button{border:0;background:none;padding:5px 9px;border-radius:5px;color:#577086;font-size:12px;}.seg button.on{background:#fff;color:#173c5a;box-shadow:0 1px 3px #1233;font-weight:700;}.small{font-size:11px;color:#697f95;}.chart-note {font-size:13px;line-height:1.5;color:#62768d;margin:10px 0 0;} .chart-note b{color:#1c5171;}.story-callout{display:flex;gap:16px;justify-content:space-between;align-items:center;padding:14px 16px;margin-top:20px;background:linear-gradient(100deg,#edf5ff,#edf8f3);border:1px solid #dceae9;border-radius:10px;font-size:14px;}.story-callout p{font-size:13px;line-height:1.45;color:#526b83;margin:6px 0 0;}.story-callout button{flex-shrink:0;border:1px solid #afcec8;background:#fff;color:#117f74;padding:9px 12px;font-size:12px;font-weight:700;border-radius:7px;}.parallel-scroll{overflow:auto;margin-top:22px;}.parallel-inner{min-width:770px;}
	footer{display:flex;justify-content:space-between;gap:16px;color:#6d8194;font-size:10px;padding-top:9px;line-height:1.4;flex-shrink:0;}.help{background:#e8f4f2;border:1px solid #b9dcd4;color:#245d57;padding:12px 16px;font-size:14px;line-height:1.5;border-radius:8px;margin-bottom:12px;}.status{padding:30px;color:#5b728a;}
	.tip{position:fixed;z-index:100;pointer-events:none;background:#fff;border:1px solid #cfdae6;box-shadow:0 9px 32px #15385c30;border-radius:10px;padding:12px 15px;max-width:260px;font-size:13px;line-height:1.45;}.tip p{margin:3px 0;}.tip-name{font-size:16px;font-weight:700;}.muted{color:#637b93;}
	@media(min-width:1500px){.workspace{grid-template-columns:minmax(0,1fr) 370px;}.canvas{padding:24px;}.view-tabs button,.rail-tabs button{font-size:14px;}h2{font-size:22px;}.chart-note{font-size:14px;}}
	@media(max-width:1150px){.page{padding:16px 16px 10px;}.workspace{grid-template-columns:minmax(0,1fr) 290px;gap:12px;}.view-tabs{gap:13px;padding:0 12px;}.view-tabs button{font-size:12px;}.new{display:none;}.overview{gap:12px;}.map-card{padding-right:12px;}.chart-options{justify-content:flex-start;}.canvas{padding:14px;}h2{font-size:17px;}.hero-actions{display:none;}.story-callout{flex-direction:column;align-items:flex-start;}.story-callout button{align-self:flex-end;}.rail-tabs{gap:12px;}.rail-content{padding:12px;}}
	@media(max-width:900px){.page{height:auto;min-height:calc(100dvh - 51px);}.workspace{grid-template-columns:1fr;}.analysis{min-height:520px;}.canvas{max-height:none;overflow:visible;}.evidence{min-height:250px;}.rail-content{overflow:visible;}.toolbar{position:sticky;top:0;z-index:8;}.view-tabs{overflow:auto;}.year{min-width:200px;}.selection-strip{flex-wrap:wrap;}.linked{margin-left:0;}.overview{gap:24px;}footer{font-size:11px;padding-bottom:8px;}.story-callout{flex-direction:row;align-items:center;}}
	@media(max-width:600px){.page{padding:14px 10px;}h1{font-size:25px;}.subtitle{font-size:13px;line-height:1.5;}.overview{grid-template-columns:1fr;}.map-card{border-right:0;border-bottom:1px solid #e8eef3;padding:0 0 20px;}.year{min-width:170px;}.toolbar{gap:8px;padding:10px;}.toolbar select{flex:1 1 140px;max-width:none;}.search{flex:1 1 140px;width:auto;}.toolbar .year{flex:1 1 190px;min-width:170px;}.selection-strip{padding:8px 10px;}.story-callout{flex-direction:column;align-items:flex-start;}.view-tabs{gap:16px;}.view-tabs button{min-height:46px;}footer{flex-direction:column;gap:3px;}}
	@media(min-width:901px) and (max-height:850px){
		.page{padding-top:14px;}.eyebrow{display:none;}.hero{margin-bottom:12px;}h1{font-size:28px;}.subtitle{margin-top:6px;font-size:13px;}.toolbar{padding:7px 12px;}.selection-strip{padding:5px 12px;}.workspace{margin-top:12px;}.view-tabs,.rail-tabs{min-height:44px;}.canvas{padding:14px 18px;}.chart-heading h2{font-size:17px;margin:5px 0 9px;}.chart-options{margin-bottom:2px;}.chart-note{font-size:12px;}.story-callout{margin-top:12px;padding:10px 12px;}
	}
	@media(min-width:901px) and (max-height:790px){
		.page {padding-top:8px}
		.hero {margin-bottom:8px}
		.workspace {margin-top:8px}
		.view-tabs,.rail-tabs {min-height:39px}
		.canvas,.rail-content {padding-block:10px}
	}
	@media(prefers-reduced-motion:reduce){:global(.explorer-root *){transition:none!important;animation:none!important;}}
</style>
