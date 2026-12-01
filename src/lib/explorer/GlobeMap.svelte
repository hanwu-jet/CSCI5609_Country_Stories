<script lang="ts">
	// The team's world map (first built on `/`), now a globe you can spin and zoom, or a flat map you can pan.
	// It shares the selection with every other view: picking a country anywhere turns the globe to it.
	import * as d3 from 'd3';
	import type { GeoPermissibleObjects } from 'd3';
	import { onMount, untrack } from 'svelte';
	import { explorer } from './state.svelte';
	import type { Country, ExplorerData, World, WorldFeature } from './types';
	import { GDP_STOPS, HAPPY_STOPS, gdpColor, happyColor, money, pointAt, windowLabel } from './util';

	let {
		data,
		world,
		active,
		onhover,
		compact = false,
		height: fixedHeight
	}: {
		data: ExplorerData;
		world: World;
		active: (c: Country) => boolean;
		onhover: (c: Country | null, ev?: MouseEvent) => void;
		compact?: boolean;
		height?: number;
	} = $props();

	const NO_DATA = '#E2E7EE';
	const FADED = '#EEF1F5';
	const SPHERE = { type: 'Sphere' } as unknown as GeoPermissibleObjects;
	const graticule = d3.geoGraticule10() as unknown as GeoPermissibleObjects;
	const HOME: [number, number] = [-12, -20];

	let globe = $derived(explorer.mapMode === 'globe');
	let width = $state(640);
	let height = $derived(fixedHeight ?? (compact ? 238 : globe ? Math.round(Math.min(width, 470)) : Math.round(width / 1.93)));
	let rot = $state<[number, number]>([...HOME]);
	let zoom = $state(1);
	let zoomTarget = $state(1);
	let pan = $state<[number, number]>([0, 0]);
	let spinning = $state(true);
	let dragging = $state(false);
	let inView = $state(true);

	let radius = $derived((Math.min(width, height) / 2 - 14) * zoom);
	let projection = $derived.by(() => {
		if (globe)
			return d3
				.geoOrthographic()
				.rotate([rot[0], rot[1], 0])
				.translate([width / 2, height / 2])
				.scale(radius)
				.clipAngle(90)
				.precision(0.6);
		const p = d3.geoNaturalEarth1().fitExtent(
			[
				[8, 8],
				[width - 8, height - 8]
			],
			SPHERE
		);
		return p.scale(p.scale() * zoom).translate([width / 2 + pan[0], height / 2 + pan[1]]);
	});
	let path = $derived(d3.geoPath(projection));
	const d = (f: WorldFeature | GeoPermissibleObjects) => path(f as unknown as GeoPermissibleObjects) ?? '';

	const shapes = $derived(world.features.filter((f) => !f.properties.small));
	const dots = $derived(world.features.filter((f) => f.properties.small));
	const byGeo = $derived(new Map(data.countries.filter((c) => c.geo).map((c) => [c.geo as string, c])));

	function value(c: Country): number | null {
		const p = pointAt(c, explorer.year);
		if (!p) return null;
		return explorer.mapMetric === 'ladder' ? p.ladder : p.gdp;
	}
	function fill(code: string) {
		const c = byGeo.get(code);
		const v = c ? value(c) : null;
		if (!c || v == null) return NO_DATA;
		if (!active(c)) return FADED;
		return explorer.mapMetric === 'ladder' ? happyColor(v) : gdpColor(v);
	}

	// where a country "is": the centre of its largest piece (so France is not pulled towards French Guiana)
	function centerOf(f: WorldFeature): [number, number] {
		if (f.properties.small) return f.geometry.coordinates as [number, number];
		const g = f.geometry as { type: string; coordinates: number[][][][] | number[][][] };
		if (g.type !== 'MultiPolygon') return d3.geoCentroid(g as unknown as GeoPermissibleObjects);
		let best: GeoPermissibleObjects | null = null;
		let area = -1;
		for (const coords of g.coordinates as number[][][][]) {
			const poly = { type: 'Polygon', coordinates: coords } as unknown as GeoPermissibleObjects;
			const a = d3.geoArea(poly);
			if (a > area) [area, best] = [a, poly];
		}
		return d3.geoCentroid(best!);
	}
	const featureOf = (name: string | null) => {
		const geo = data.countries.find((c) => c.whrName === name)?.geo;
		return geo ? (world.features.find((f) => f.properties.code === geo) ?? null) : null;
	};
	let selected = $derived(featureOf(explorer.selected));
	let hovered = $derived(featureOf(explorer.hovered));
	const facing = (lonlat: [number, number]) => !globe || d3.geoDistance(lonlat, [-rot[0], -rot[1]]) < Math.PI / 2 - 0.03;
	const xy = (lonlat: [number, number]) => projection(lonlat) ?? [0, 0];
	let pulse = $derived(selected && facing(centerOf(selected)) ? xy(centerOf(selected)) : null);

	// ------------------------------------------------------------ motion: idle spin, flights, smooth zoom
	// recordings for the slides slow the page down and set __rate; real readers get 1
	const rate = () => (globalThis as { __rate?: number }).__rate ?? 1;
	let flight: { from: [number, number]; to: [number, number]; t: number } | null = null;
	let wrap: HTMLDivElement;

	onMount(() => {
		// a still globe for people who ask for less motion, and for demos: /explorer?spin=0
		if (matchMedia('(prefers-reduced-motion: reduce)').matches || new URLSearchParams(location.search).get('spin') === '0')
			spinning = false;
		const io = new IntersectionObserver(([e]) => (inView = e.isIntersecting));
		io.observe(wrap);
		let last = performance.now();
		let raf = 0;
		const tick = (now: number) => {
			const dt = Math.min(64, now - last) * rate();
			last = now;
			if (flight) {
				flight.t = Math.min(1, flight.t + dt / 1100);
				const e = d3.easeCubicInOut(flight.t);
				rot = [mixN(flight.from[0], flight.to[0], e), mixN(flight.from[1], flight.to[1], e)];
				if (flight.t >= 1) flight = null;
			} else if (spinning && !dragging && globe && inView) {
				rot = [rot[0] + dt * 0.006, rot[1]];
			}
			if (Math.abs(zoomTarget - zoom) > 0.002) zoom += (zoomTarget - zoom) * Math.min(1, dt / 120);
			raf = requestAnimationFrame(tick);
		};
		raf = requestAnimationFrame(tick);
		return () => {
			cancelAnimationFrame(raf);
			io.disconnect();
		};
	});
	const mixN = (a: number, b: number, t: number) => a + (b - a) * t;

	// picking a country anywhere on the page turns the globe to face it
	let lastPick: string | null = null;
	$effect(() => {
		const name = explorer.selected;
		if (name === lastPick) return;
		lastPick = name;
		const f = featureOf(name);
		if (!f || !untrack(() => globe)) return;
		const [lon, lat] = centerOf(f);
		const now = untrack(() => rot);
		const turn = ((-lon - now[0] + 540) % 360) - 180; // the short way round
		spinning = false;
		flight = { from: [...now], to: [now[0] + turn, -Math.max(-50, Math.min(50, lat))], t: 0 };
	});

	// ------------------------------------------------------------ drag to spin (globe) or pan (flat)
	let drag: { x: number; y: number; r: [number, number]; p: [number, number]; moved: boolean } | null = null;
	let swallowClick = false;
	function down(ev: PointerEvent) {
		if (ev.button !== 0) return;
		// (not preventDefault here: that would also cancel the mousedown whose default the action below blocks)
		document.body.style.userSelect = 'none'; // no text gets selected while the globe is dragged
		spinning = false;
		flight = null;
		drag = { x: ev.clientX, y: ev.clientY, r: [rot[0], rot[1]], p: [pan[0], pan[1]], moved: false };
		window.addEventListener('pointermove', move);
		window.addEventListener('pointerup', up, { once: true });
	}
	function move(ev: PointerEvent) {
		if (!drag) return;
		const dx = ev.clientX - drag.x;
		const dy = ev.clientY - drag.y;
		if (!drag.moved && Math.hypot(dx, dy) < 4) return;
		drag.moved = true;
		dragging = true;
		onhover(null);
		if (globe) {
			const k = 60 / radius; // about one radian per radius dragged
			rot = [drag.r[0] + dx * k, Math.max(-80, Math.min(80, drag.r[1] - dy * k))];
		} else pan = [drag.p[0] + dx, drag.p[1] + dy];
	}
	function up() {
		window.removeEventListener('pointermove', move);
		document.body.style.userSelect = '';
		swallowClick = !!drag?.moved;
		drag = null;
		dragging = false;
		setTimeout(() => (swallowClick = false), 0);
	}
	function enter(f: WorldFeature, ev: MouseEvent) {
		if (dragging) return;
		const c = byGeo.get(f.properties.code);
		onhover(c && value(c) != null ? c : null, ev);
	}
	function pick(f: WorldFeature) {
		if (swallowClick) return;
		const c = byGeo.get(f.properties.code);
		if (c) explorer.selected = explorer.selected === c.whrName ? null : c.whrName;
	}
	function zoomTo(z: number) {
		spinning = false;
		zoomTarget = Math.max(1, Math.min(8, z));
	}
	function reset() {
		flight = { from: [...rot], to: [...HOME], t: 0 };
		zoomTarget = 1;
		pan = [0, 0];
	}
	// pinch on a trackpad (or ctrl/cmd + wheel) zooms; a plain wheel still scrolls the page.
	// A press on the map never starts a text selection, even if the drag leaves the map.
	function pinch(node: HTMLElement) {
		const h = (ev: WheelEvent) => {
			if (!ev.ctrlKey && !ev.metaKey) return;
			ev.preventDefault();
			zoomTo(zoomTarget * Math.exp(-ev.deltaY * 0.01));
		};
		const noSelect = (ev: MouseEvent) => (ev.target as Element).closest('svg') && ev.preventDefault();
		node.addEventListener('wheel', h, { passive: false });
		node.addEventListener('mousedown', noSelect);
		return {
			destroy: () => {
				node.removeEventListener('wheel', h);
				node.removeEventListener('mousedown', noSelect);
			}
		};
	}

	// ------------------------------------------------------------ legend and the ranking beside the globe
	const LW = 210;
	let ladder = $derived(explorer.mapMetric === 'ladder');
	let legendX = $derived(
		ladder ? d3.scaleLinear().domain([2.5, 7.8]).range([0, LW]) : d3.scaleLog().domain([800, 120000]).range([0, LW])
	);
	let legendTicks = $derived(ladder ? [3, 4, 5, 6, 7] : [1000, 3000, 10000, 30000, 100000]);
	let stops = $derived((ladder ? HAPPY_STOPS : GDP_STOPS).map((c, i, a) => ({ o: i / (a.length - 1), c })));
	let ranked = $derived(
		data.countries
			.map((c) => ({ c, p: pointAt(c, explorer.year) }))
			.filter((r) => r.p)
			.sort((a, b) => b.p!.ladder - a.p!.ladder)
	);
	let top = $derived(ranked.slice(0, 5));
	let bottom = $derived(ranked.slice(-5).reverse());
	const bar = d3.scaleLinear().domain([0, 8]).range([0, 100]);
</script>

<div class="map-body" class:flat={!globe} class:compact>
	<div class="globe-wrap" bind:this={wrap} bind:clientWidth={width} use:pinch>
		<svg
			{width}
			{height}
			class:grabbing={dragging}
			role="img"
			aria-label={`${globe ? 'Globe' : 'World map'} colored by ${ladder ? 'life evaluation' : 'GDP per capita'}, ${windowLabel(explorer.year)}`}
			onpointerdown={down}
		>
			<defs>
				<radialGradient id="gm-ocean" cx="40%" cy="34%" r="70%">
					<stop offset="0%" stop-color="#FFFFFF" />
					<stop offset="55%" stop-color="#E6F0FB" />
					<stop offset="100%" stop-color="#CADCF2" />
				</radialGradient>
				<radialGradient id="gm-shine" cx="32%" cy="26%" r="60%">
					<stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.5" />
					<stop offset="45%" stop-color="#FFFFFF" stop-opacity="0.08" />
					<stop offset="100%" stop-color="#FFFFFF" stop-opacity="0" />
				</radialGradient>
				<radialGradient id="gm-shadow" cx="50%" cy="50%" r="50%">
					<stop offset="0%" stop-color="#1E3A5F" stop-opacity="0.22" />
					<stop offset="100%" stop-color="#1E3A5F" stop-opacity="0" />
				</radialGradient>
				<filter id="gm-air" x="-10%" y="-10%" width="120%" height="120%">
					<feGaussianBlur stdDeviation="7" />
				</filter>
			</defs>

			{#if globe && zoom < 1.25}
				<ellipse cx={width / 2} cy={height / 2 + radius * 0.98} rx={radius * 0.78} ry={radius * 0.1} fill="url(#gm-shadow)" />
				<path d={d(SPHERE)} class="air" filter="url(#gm-air)" />
			{/if}
			<path d={d(SPHERE)} class="sphere" />
			<path d={d(graticule)} class="graticule" />

			<g>
				{#each shapes as f (f.properties.code + f.properties.name)}
					<path
						d={d(f)}
						fill={fill(f.properties.code)}
						class="country"
						data-code={f.properties.code}
						aria-label={f.properties.name}
						role="presentation"
						onmouseenter={(ev) => enter(f, ev)}
						onmousemove={(ev) => enter(f, ev)}
						onmouseleave={() => onhover(null)}
						onclick={() => pick(f)}
					/>
				{/each}
				{#each dots as f (f.properties.code)}
					{@const ll = f.geometry.coordinates as [number, number]}
					{#if facing(ll)}
						{@const [x, y] = xy(ll)}
						<circle
							cx={x}
							cy={y}
							r={4 * Math.sqrt(zoom)}
							fill={fill(f.properties.code)}
							class="small"
							data-code={f.properties.code}
							aria-label={f.properties.name}
							role="presentation"
							onmouseenter={(ev) => enter(f, ev)}
							onmousemove={(ev) => enter(f, ev)}
							onmouseleave={() => onhover(null)}
							onclick={() => pick(f)}
						/>
					{/if}
				{/each}
			</g>

			{#if hovered && hovered !== selected}
				{#if hovered.properties.small}
					{#if facing(hovered.geometry.coordinates as [number, number])}
						{@const [x, y] = xy(hovered.geometry.coordinates as [number, number])}<circle cx={x} cy={y} r="7" class="outline hover" />
					{/if}
				{:else}<path d={d(hovered)} class="outline hover" />{/if}
			{/if}
			{#if selected}
				{#if selected.properties.small}
					{#if facing(selected.geometry.coordinates as [number, number])}
						{@const [x, y] = xy(selected.geometry.coordinates as [number, number])}<circle cx={x} cy={y} r="7.5" class="outline sel" />
					{/if}
				{:else}<path d={d(selected)} class="outline sel" />{/if}
				{#if pulse}<circle class="pulse" cx={pulse[0]} cy={pulse[1]} r="6" />{/if}
			{/if}
			{#if globe}<path d={d(SPHERE)} class="shine" />{/if}
		</svg>

		<div class="zoom" role="group" aria-label="Zoom">
			<button onclick={() => zoomTo(zoomTarget * 1.6)} aria-label="Zoom in">+</button>
			<button onclick={() => zoomTo(zoomTarget / 1.6)} aria-label="Zoom out">−</button>
			<button onclick={reset} aria-label="Reset the view" class="home">⟲</button>
		</div>
	</div>

	<div class="side">
		<div class="legend">
			<p class="lt">{ladder ? 'Life evaluation (0–10)' : 'GDP per capita'}, {windowLabel(explorer.year)}</p>
			<svg width={LW + 8} height="34" aria-hidden="true">
				<defs>
					<linearGradient id="gm-ramp">
						{#each stops as s (s.o)}<stop offset={s.o} stop-color={s.c} />{/each}
					</linearGradient>
				</defs>
				<rect x="4" y="2" width={LW} height="10" rx="5" fill="url(#gm-ramp)" />
				{#each legendTicks as t (t)}
					<text x={4 + legendX(t)} y="29" text-anchor="middle">{ladder ? t : money(t)}</text>
				{/each}
			</svg>
			<p class="nd"><i style="background:{NO_DATA}"></i>no data</p>
		</div>
		{#if globe && !compact}
			{#each [{ title: 'Happiest', rows: top }, { title: 'Least happy', rows: bottom }] as list (list.title)}
				<div class="rank">
					<p class="rt">{list.title}</p>
					{#each list.rows as { c, p } (c.whrName)}
						<button
							class="row"
							class:on={explorer.selected === c.whrName}
							onclick={() => (explorer.selected = explorer.selected === c.whrName ? null : c.whrName)}
							onmouseenter={(ev) => onhover(c, ev)}
							onmouseleave={() => onhover(null)}
						>
							<span class="n">{p!.rank}</span>
							<span class="name">{c.name}</span>
							<span class="track"><span class="fillbar" style="width:{bar(p!.ladder)}%; background:{happyColor(p!.ladder)}"></span></span>
							<b>{p!.ladder.toFixed(2)}</b>
						</button>
					{/each}
				</div>
			{/each}
		{/if}
	</div>
</div>

<style>
	.map-body { display: flex; gap: 22px; align-items: center; min-width: 0; }
	.map-body.flat { flex-direction: column; align-items: stretch; }
	.globe-wrap { position: relative; flex: 1 1 auto; min-width: 0; user-select: none; -webkit-user-select: none; }
	.map-body:not(.flat) .side { flex: 0 0 250px; }
	.map-body.flat .side { display: flex; }
	svg { display: block; overflow: hidden; font-family: Arial, Helvetica, sans-serif; touch-action: none; cursor: grab; user-select: none; }
	svg.grabbing { cursor: grabbing; }
	.sphere { fill: url(#gm-ocean); stroke: #B9CCE6; stroke-width: 1; }
	.air { fill: none; stroke: #8DB4F0; stroke-width: 10; opacity: 0.35; }
	.graticule { fill: none; stroke: #1E3A5F; stroke-opacity: 0.07; stroke-width: 0.7; pointer-events: none; }
	.country { stroke: #FFFFFF; stroke-width: 0.6; cursor: pointer; transition: fill 450ms; }
	.small { stroke: #FFFFFF; stroke-width: 1; cursor: pointer; transition: fill 450ms; }
	.outline { fill: none; stroke: #0F172A; pointer-events: none; }
	.outline.hover { stroke-width: 1.3; }
	.outline.sel { stroke-width: 2.4; }
	.shine { fill: url(#gm-shine); pointer-events: none; }
	.pulse {
		fill: none; stroke: #0F172A; stroke-width: 2; pointer-events: none;
		transform-box: fill-box; transform-origin: center; animation: pulse 1.8s ease-out infinite;
	}
	@keyframes pulse {
		from { transform: scale(1); opacity: 0.85; }
		to { transform: scale(4.2); opacity: 0; }
	}
	.zoom { position: absolute; left: 4px; bottom: 6px; display: flex; flex-direction: column; gap: 6px; }
	.zoom button {
		width: 34px; height: 34px; border-radius: 10px; border: 1px solid #E2E8F0; background: #FFFFFF; color: #0F172A;
		font: 700 18px/1 Arial, Helvetica, sans-serif; cursor: pointer; box-shadow: 0 2px 8px rgba(15, 23, 42, 0.08);
	}
	.zoom button:hover { border-color: #94A3B8; }
	.zoom .home { font-size: 16px; }
	.side { display: flex; flex-direction: column; gap: 16px; }
	.map-body.flat .side { flex-direction: row; justify-content: center; }
	.legend .lt { margin: 0 0 6px; font-size: 13.5px; font-weight: 700; color: #1E293B; }
	.legend text { font-size: 12.5px; fill: #64748B; }
	.nd { margin: 2px 0 0; display: flex; align-items: center; gap: 7px; font-size: 13px; color: #64748B; }
	.nd i { display: inline-block; width: 13px; height: 11px; border-radius: 3px; }
	.rank .rt { margin: 0 0 6px; font-size: 13.5px; font-weight: 700; color: #1E293B; }
	.row {
		all: unset; box-sizing: border-box; width: 100%; display: grid; grid-template-columns: 30px 1fr 56px 38px; align-items: center;
		gap: 8px; padding: 5px 8px; border-radius: 8px; cursor: pointer; font-size: 14px; color: #1E293B;
	}
	.row:hover, .row.on { background: #EEF3FA; }
	.row .n { color: #94A3B8; font-size: 12.5px; font-variant-numeric: tabular-nums; }
	.row .name { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.row b { text-align: right; font-variant-numeric: tabular-nums; }
	.track { height: 6px; border-radius: 3px; background: #EEF1F5; overflow: hidden; }
	.fillbar { display: block; height: 100%; border-radius: 3px; }
	.map-body.compact { flex-direction: column; align-items: stretch; gap: 1px; }
	.map-body.compact .side { flex: none; display: block; }
	.compact .legend { display: grid; grid-template-columns: 1fr auto; align-items: center; column-gap: 12px; max-width: 420px; margin: 0 auto; }
	.compact .legend .lt { grid-column: 1 / -1; margin: 0 0 1px; font-size: 11px; font-weight: 600; }
	.compact .legend text { font-size: 11px; }
	.compact .legend svg { max-width: 100%; cursor: default; }
	.compact .nd { margin: 0 0 15px; white-space: nowrap; font-size: 10px; gap: 5px; }
	.compact .nd i { width: 10px; height: 8px; }
	.compact .zoom { left: 0; bottom: 12px; gap: 4px; }
	.compact .zoom button { width: 28px; height: 28px; border-radius: 8px; font-size: 16px; }
	.compact .zoom .home { font-size: 14px; }
	@media (max-width: 760px) {
		.map-body { flex-direction: column; align-items: stretch; }
		.map-body:not(.flat) .side { flex: none; }
	}
	@media (prefers-reduced-motion: reduce) {
		.pulse { animation: none; }
	}
</style>
