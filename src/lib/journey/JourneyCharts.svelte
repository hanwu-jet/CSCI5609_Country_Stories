<script lang="ts">
	import * as d3 from 'd3';
	import { onDestroy, onMount, untrack } from 'svelte';
	import CountryBadge from './CountryBadge.svelte';
	import type { Country, Point } from '../explorer/types';
	import { money, windowLabel } from '../explorer/util';

	let { country, comparison = null, mode, year = 2025, onyear, countries = [], years = [], showReadout = true, storyIdentity = false, identityInFlight = false }: {
		country: Country;
		comparison?: Country | null;
		mode: 'history' | 'relationship';
		year?: number;
		onyear?: (year: number) => void;
		countries: Country[];
		years: number[];
		showReadout?: boolean;
		storyIdentity?: boolean;
		identityInFlight?: boolean;
	} = $props();

	type Metric = 'gdp' | 'ladder';
	type Track = { country: Country; color: string; dashed: boolean; records: Map<number, Point> };
	type PositionedLabel = { track: Track; px: number; py: number; x: number; y: number; lines: string[]; width: number; height: number };
	type IdentityMotion = { country: string; fromYear: number; toYear: number; fromValue: number; toValue: number; progress: number };
	const TEAL = '#098B80';
	const CORAL = '#D96B5F';
	const IDENTITY_SIZE = 24;
	const exactMoney = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
	const exactScore = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 3 });
	const metricValue = (point: Point | undefined, metric: Metric): number | null => {
		const value = point?.[metric];
		return value == null || !Number.isFinite(value) || (metric === 'gdp' && value <= 0) ? null : value;
	};
	const formatGdp = (value: number | null) => value == null ? 'No income data' : `$${exactMoney.format(value)}`;
	const formatScore = (value: number | null) => value == null ? 'No survey data' : exactScore.format(value);
	const recordMap = (c: Country) => new Map(c.series.map((point) => [point.y, point]));
	let width = $state(850);
	let playing = $state(false);
	let timer: ReturnType<typeof setInterval> | undefined;
	let reducedMotion = $state(true);
	let identityMotion = $state<IdentityMotion | null>(null);
	let identityFrame: number | undefined;
	let motionEpoch = 0;
	let tracks: Track[] = $derived([
		{ country, color: TEAL, dashed: false, records: recordMap(country) },
		...(comparison && comparison.whrName !== country.whrName
			? [{ country: comparison, color: CORAL, dashed: true, records: recordMap(comparison) }] : [])
	]);
	let timelineYears = $derived.by(() => {
		const supplied = years.filter(Number.isInteger);
		const fallback = tracks.flatMap((track) => track.country.series.map((point) => point.y)).filter(Number.isInteger);
		return [...new Set(supplied.length ? supplied : fallback.length ? fallback : [year])].sort((a, b) => a - b);
	});
	let firstYear = $derived(timelineYears[0]);
	let lastYear = $derived(timelineYears[timelineYears.length - 1]);
	// Include unobserved intervening years so a line never bridges a missing window.
	let fullYears = $derived(Array.from({ length: Math.max(1, lastYear - firstYear + 1) }, (_, index) => firstYear + index));
	let yearIndex = $derived(Math.max(0, timelineYears.indexOf(year)));
	let current = $derived(tracks.map((track) => ({
		...track,
		point: track.records.get(year),
		gdp: metricValue(track.records.get(year), 'gdp'),
		ladder: metricValue(track.records.get(year), 'ladder')
	})));

	function cancelIdentityMotion() {
		motionEpoch += 1;
		if (identityFrame !== undefined) cancelAnimationFrame(identityFrame);
		identityFrame = undefined;
		identityMotion = null;
		if (timer === undefined) playing = false;
	}
	function moveIdentity(fromYear: number, toYear: number, animate: boolean) {
		cancelIdentityMotion();
		const fromValue = metricValue(tracks[0].records.get(fromYear), 'ladder');
		const toValue = metricValue(tracks[0].records.get(toYear), 'ladder');
		// The line itself has a gap if an intervening year or either observation is missing.
		// Only adjacent observed windows can have a visual transition; no data is interpolated.
		if (!animate || !storyIdentity || mode !== 'history' || identityInFlight || reducedMotion
			|| toYear - fromYear !== 1 || fromValue == null || toValue == null) return;
		const motion: IdentityMotion = { country: country.whrName, fromYear, toYear, fromValue, toValue, progress: 0 };
		identityMotion = motion;
		const epoch = motionEpoch;
		const started = performance.now();
		const frame = (now: number) => {
			if (epoch !== motionEpoch) return;
			if (year !== toYear || country.whrName !== motion.country || mode !== 'history'
				|| !storyIdentity || identityInFlight || reducedMotion) { cancelIdentityMotion(); return; }
			const elapsed = Math.min(1, (now - started) / 680);
			if (elapsed === 1) { cancelIdentityMotion(); return; }
			const progress = elapsed * elapsed * (3 - 2 * elapsed);
			identityMotion = { ...motion, progress };
			identityFrame = requestAnimationFrame(frame);
		};
		identityFrame = requestAnimationFrame(frame);
	}
	function stop() { clearInterval(timer); timer = undefined; playing = false; cancelIdentityMotion(); }
	function setYear(next: number, animate = false) {
		const previous = year;
		year = next;
		onyear?.(next);
		moveIdentity(previous, next, animate);
	}
	function togglePlay() {
		if (playing) { stop(); return; }
		if (timelineYears.length < 2) return;
		if (year >= lastYear || !timelineYears.includes(year)) setYear(firstYear);
		playing = true;
		timer = setInterval(() => {
			const index = timelineYears.indexOf(year);
			const next = timelineYears[index + 1];
			if (next === undefined) { stop(); return; }
			setYear(next, true);
			if (next === lastYear) {
				clearInterval(timer); timer = undefined;
				// Let the last observed segment finish before returning the button to Play.
				if (identityFrame === undefined) playing = false;
			}
		}, 1050);
	}
	/** Route entry can start the existing timeline after its identity flight lands. */
	export function playStory() {
		if (storyIdentity && mode === 'history' && !identityInFlight && !playing) togglePlay();
	}
	export function pauseStory() {
		stop();
	}
	onMount(() => {
		const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
		const update = () => { reducedMotion = preference.matches; if (preference.matches) cancelIdentityMotion(); };
		update();
		preference.addEventListener('change', update);
		return () => preference.removeEventListener('change', update);
	});
	onDestroy(stop);
	$effect(() => {
		// A new country or another chart mode begins with a still, inspectable view.
		void country.whrName;
		void mode;
		stop();
	});
	$effect(() => {
		const targetYear = year;
		const targetCountry = country.whrName;
		const enabled = storyIdentity && mode === 'history' && !reducedMotion;
		const inFlight = identityInFlight;
		untrack(() => {
			if (inFlight) { stop(); return; }
			if (!enabled || (identityMotion && (identityMotion.toYear !== targetYear || identityMotion.country !== targetCountry))) cancelIdentityMotion();
		});
	});

	const historyHeight = 340;
	const panels: { metric: Metric; title: string; unit: string; top: number; bottom: number }[] = [
		{ metric: 'gdp', title: 'Income per person', unit: 'GDP · purchasing power parity', top: 36, bottom: 132 },
		{ metric: 'ladder', title: 'Life evaluation', unit: 'Happiness score · 0–10', top: 190, bottom: 286 }
	];
	let outsideLabels = $derived(width >= 640);
	let historyRight = $derived(Math.max(160, width - (outsideLabels ? Math.min(204, Math.max(125, Math.max(...tracks.map((t) => t.country.name.length)) * 7.2 + 18)) : 20)));
	let historyX = $derived(d3.scaleLinear().domain(firstYear === lastYear ? [firstYear - 0.5, lastYear + 0.5] : [firstYear, lastYear]).range([62, historyRight]));
	let maxGdp = $derived(d3.max(tracks.flatMap((track) => fullYears.map((y) => metricValue(track.records.get(y), 'gdp')).filter((v): v is number => v != null))) ?? 1);
	let gdpY = $derived(d3.scaleLinear().domain([0, maxGdp * 1.08]).nice(3).range([panels[0].bottom, panels[0].top]));
	let happinessY = $derived(d3.scaleLinear().domain([0, 10]).range([panels[1].bottom, panels[1].top]));
	let historyIdentity = $derived.by(() => {
		const value = metricValue(tracks[0].records.get(year), 'ladder');
		if (value == null || year < firstYear || year > lastYear) return null;
		if (identityMotion?.country === country.whrName && identityMotion.toYear === year) {
			const m = identityMotion;
			return { x: historyX(m.fromYear + (m.toYear - m.fromYear) * m.progress), y: happinessY(m.fromValue + (m.toValue - m.fromValue) * m.progress) };
		}
		return { x: historyX(year), y: happinessY(value) };
	});
	let historyTicks = $derived.by(() => {
		if (timelineYears.length <= 1) return timelineYears;
		const count = width < 580 ? 3 : 5;
		return [...new Set(Array.from({ length: count }, (_, i) => timelineYears[Math.round(i * (timelineYears.length - 1) / (count - 1))]))];
	});
	const historyY = (metric: Metric) => metric === 'gdp' ? gdpY : happinessY;
	function historyPath(track: Track, metric: Metric) {
		return d3.line<number>().defined((year) => metricValue(track.records.get(year), metric) != null)
			.x((year) => historyX(year)).y((year) => historyY(metric)(metricValue(track.records.get(year), metric)!))(fullYears) ?? '';
	}
	function wrapName(name: string, limit = 24): string[] {
		if (name.length <= limit) return [name];
		const words = name.split(' ');
		const lines = [''];
		for (const word of words) {
			const i = lines.length - 1;
			if (lines[i] && `${lines[i]} ${word}`.length > limit) lines.push(word);
			else lines[i] = `${lines[i]} ${word}`.trim();
		}
		return lines;
	}
	function historyLabels(metric: Metric) {
		const panel = panels.find((p) => p.metric === metric)!;
		const labels = tracks.map((track) => {
			const endYear = [...fullYears].reverse().find((year) => metricValue(track.records.get(year), metric) != null);
			if (endYear === undefined) return null;
			const value = metricValue(track.records.get(endYear), metric)!;
			const lines = wrapName(track.country.name, outsideLabels ? 25 : 21);
			return { track, endYear, px: historyX(endYear), py: historyY(metric)(value), lines,
				y: Math.max(panel.top + 12, Math.min(panel.bottom - 5 - (lines.length - 1) * 16, historyY(metric)(value) - (outsideLabels ? 0 : 13))) };
		}).filter((label): label is NonNullable<typeof label> => label !== null).sort((a, b) => a.y - b.y);
		for (let i = 1; i < labels.length; i++) labels[i].y = Math.max(labels[i].y, labels[i - 1].y + labels[i - 1].lines.length * 16 + 6);
		for (let i = labels.length - 1; i >= 0; i--) {
			const upper = i < labels.length - 1 ? labels[i + 1].y - labels[i].lines.length * 16 - 6 : panel.bottom - 4 - (labels[i].lines.length - 1) * 16;
			labels[i].y = Math.min(labels[i].y, upper);
		}
		return labels;
	}
	let incomeLabels = $derived(historyLabels('gdp'));
	let happinessLabels = $derived(historyLabels('ladder'));

	const relationshipHeight = 400;
	const relationTop = 32;
	const relationBottom = 334;
	let relationRight = $derived(Math.max(180, width - 24));
	let universe = $derived([...new Map([...countries, country, ...(comparison ? [comparison] : [])].map((c) => [c.whrName, c])).values()]);
	let relationshipPoints = $derived(universe.map((c) => {
		const point = c.series.find((p) => p.y === year);
		return { country: c, gdp: metricValue(point, 'gdp'), ladder: metricValue(point, 'ladder') };
	}).filter((p): p is { country: Country; gdp: number; ladder: number } => p.gdp != null && p.ladder != null));
	let relationDomain = $derived.by(() => {
		const min = d3.min(relationshipPoints, (point) => point.gdp) ?? 700;
		const max = d3.max(relationshipPoints, (point) => point.gdp) ?? 150000;
		return [Math.max(1, min * 0.8), Math.max(min * 1.5, max * 1.15)] as [number, number];
	});
	let relationX = $derived(d3.scaleLog().domain(relationDomain).range([62, relationRight]));
	let relationY = $derived(d3.scaleLinear().domain([0, 10]).range([relationBottom, relationTop]));
	let relationTicks = $derived((width < 560 ? [1000, 10000, 100000] : [500, 1000, 3000, 10000, 30000, 100000, 300000]).filter((v) => v >= relationDomain[0] && v <= relationDomain[1]));
	let relationMedianGdp = $derived(d3.median(relationshipPoints, (point) => point.gdp) ?? null);
	let relationMedianLadder = $derived(d3.median(relationshipPoints, (point) => point.ladder) ?? null);
	let highlights = $derived(current.filter((track) => track.gdp != null && track.ladder != null));
	const overlaps = (a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }) =>
		a.x < b.x + b.width + 6 && a.x + a.width + 6 > b.x && a.y < b.y + b.height + 5 && a.y + a.height + 5 > b.y;
	let relationLabels = $derived.by(() => {
		const placed: PositionedLabel[] = [];
		const highlightedPoints = highlights.map((track) => ({ x: relationX(track.gdp!), y: relationY(track.ladder!) }));
		for (const [index, track] of highlights.entries()) {
			const px = relationX(track.gdp!);
			const py = relationY(track.ladder!);
			const lines = wrapName(track.country.name, width < 500 ? 17 : 25);
			const labelWidth = Math.min(relationRight - 70, Math.max(...lines.map((line) => line.length)) * 7.5 + 4);
			const labelHeight = lines.length * 17;
			const candidates = [
				{ x: px + 12, y: py - labelHeight - 9 }, { x: px - labelWidth - 12, y: py - labelHeight - 9 },
				{ x: px + 12, y: py + 11 }, { x: px - labelWidth - 12, y: py + 11 },
				{ x: px - labelWidth / 2, y: py - labelHeight - 16 }, { x: px - labelWidth / 2, y: py + 17 }
			].map((candidate) => ({ ...candidate, width: labelWidth, height: labelHeight }));
			const chosen = candidates.find((candidate) => candidate.x >= 65 && candidate.x + candidate.width <= relationRight - 2 && candidate.y >= relationTop + 2 && candidate.y + candidate.height <= relationBottom - 2
				&& !placed.some((other) => overlaps(candidate, other))
				&& !highlightedPoints.some((point, i) => i !== index && overlaps(candidate, { x: point.x - 8, y: point.y - 8, width: 16, height: 16 })));
			const position = chosen ?? { x: Math.max(65, Math.min(relationRight - labelWidth - 2, px + 12)), y: Math.max(relationTop + 2, Math.min(relationBottom - labelHeight - 2, py - labelHeight - 12)), width: labelWidth, height: labelHeight };
			if (!chosen && placed.some((other) => overlaps(position, other))) position.y = Math.max(relationTop + 2, Math.min(relationBottom - labelHeight - 2, placed[0].y + placed[0].height + 10));
			placed.push({ track, px, py, lines, ...position });
		}
		return placed;
	});
	function relationLeader(label: PositionedLabel) {
		const x2 = Math.max(label.x, Math.min(label.x + label.width, label.px));
		const y2 = Math.max(label.y, Math.min(label.y + label.height, label.py));
		const dx = x2 - label.px, dy = y2 - label.py;
		const length = Math.hypot(dx, dy);
		const inset = storyIdentity && label.track.country.whrName === country.whrName ? Math.min(IDENTITY_SIZE / 2 + 1, length) : 0;
		return { x1: label.px + (length ? dx / length * inset : 0), y1: label.py + (length ? dy / length * inset : 0), x2, y2 };
	}
	function pointTitle(c: Country, point: Point | undefined) {
		return `${c.name} · ${windowLabel(point?.y ?? year)}. GDP per person: ${formatGdp(metricValue(point, 'gdp'))} (PPP). Life evaluation: ${formatScore(metricValue(point, 'ladder'))} out of 10.`;
	}
</script>

<div class="journey-charts" bind:clientWidth={width}>
	{#if mode === 'history'}
		<div class="timeline">
			<button class="play" onclick={togglePlay} disabled={timelineYears.length < 2} aria-pressed={playing}>{playing ? 'Pause' : 'Play timeline'}</button>
			<label class="year-control"><span>Survey window <b>{windowLabel(year)}</b></span><input type="range" min="0" max={Math.max(0, timelineYears.length - 1)} step="1" value={yearIndex} disabled={timelineYears.length < 2} aria-label="Survey window" aria-valuetext={windowLabel(year)} oninput={(event) => { stop(); setYear(timelineYears[+event.currentTarget.value]); }} /></label>
		</div>
		<svg class="history-chart" {width} height={historyHeight} role="img" aria-label={`Income and life-evaluation histories for ${tracks.map((track) => track.country.name).join(' and ')}. Both charts share a time axis. The marked survey window is ${windowLabel(year)}.`}>
			<desc>GDP per person uses purchasing power parity and a shared linear scale. Life evaluation uses the full 0 to 10 scale. Teal is {country.name}{comparison && comparison.whrName !== country.whrName ? `; the dashed coral line is ${comparison.name}` : ''}. Gaps represent missing observations. {storyIdentity ? 'The fixed-size country marble follows adjacent observed happiness segments during playback; values remain reported survey-window observations.' : ''} {showReadout ? 'Current values are listed below.' : 'Country values are shown in the surrounding story.'}</desc>
			{#each panels as panel}
				<text class="plot-title" x="0" y={panel.top - 23}>{panel.title}</text>
				<text class="plot-unit" x={width} y={panel.top - (width < 420 ? 8 : 23)} text-anchor="end">{panel.unit}</text>
				{#each panel.metric === 'gdp' ? gdpY.ticks(3) : [0, 5, 10] as tick}
					<line class="grid" x1="62" x2={historyRight} y1={historyY(panel.metric)(tick)} y2={historyY(panel.metric)(tick)} />
					<text class="tick" x="51" y={historyY(panel.metric)(tick)} dy=".34em" text-anchor="end">{panel.metric === 'gdp' ? money(tick) : tick}</text>
				{/each}
				{#if year >= firstYear && year <= lastYear}<line class="time-guide" x1={historyX(year)} x2={historyX(year)} y1={panel.top} y2={panel.bottom} />{/if}
				{#each tracks as track}
					<path class="history-line" d={historyPath(track, panel.metric)} stroke={track.color} stroke-dasharray={track.dashed ? '7 4' : undefined} />
					{#each fullYears as observationYear}
						{@const value = metricValue(track.records.get(observationYear), panel.metric)}
						{#if value != null}<circle cx={historyX(observationYear)} cy={historyY(panel.metric)(value)} r="2.2" fill={track.color}><title>{pointTitle(track.country, track.records.get(observationYear))}</title></circle>{/if}
					{/each}
					{@const now = metricValue(track.records.get(year), panel.metric)}
					{#if now != null && year >= firstYear && year <= lastYear}
						{#if !(storyIdentity && panel.metric === 'ladder' && track.country.whrName === country.whrName)}<circle class="current-marker" cx={historyX(year)} cy={historyY(panel.metric)(now)} r="5.7" stroke={track.color}><title>{pointTitle(track.country, track.records.get(year))}</title></circle>{/if}
					{/if}
				{/each}
				{#each panel.metric === 'gdp' ? incomeLabels : happinessLabels as label}
					<line class="label-leader" x1={label.px + (outsideLabels ? 4 : -4)} y1={label.py} x2={outsideLabels ? historyRight + 8 : historyRight - 4} y2={label.y - 4} stroke={label.track.color} />
					<text class="direct-label" x={outsideLabels ? historyRight + 12 : historyRight - 4} y={label.y} text-anchor={outsideLabels ? 'start' : 'end'} fill={label.track.color}><title>{label.track.country.name}: last available observation {windowLabel(label.endYear)}</title>{#each label.lines as line, index}<tspan x={outsideLabels ? historyRight + 12 : historyRight - 4} dy={index ? 16 : 0}>{line}</tspan>{/each}</text>
				{/each}
				{#if tracks.every((track) => fullYears.every((year) => metricValue(track.records.get(year), panel.metric) == null))}<text class="empty-chart" x={(62 + historyRight) / 2} y={(panel.top + panel.bottom) / 2} text-anchor="middle">No {panel.metric === 'gdp' ? 'income' : 'life-evaluation'} observations</text>{/if}
				{#if storyIdentity && panel.metric === 'ladder' && historyIdentity}
					<g data-story-marker="history" data-story-country={country.whrName} transform={`translate(${historyIdentity.x} ${historyIdentity.y})`} style:opacity={identityInFlight ? 0 : 1}>
						<title>{pointTitle(country, tracks[0].records.get(year))}</title>
						<CountryBadge {country} {year} size={IDENTITY_SIZE} x={-IDENTITY_SIZE / 2} y={-IDENTITY_SIZE / 2} />
					</g>
				{/if}
			{/each}
			{#each historyTicks as tick}<text class="tick x-tick" x={historyX(tick)} y="311" text-anchor={!outsideLabels && tick === lastYear ? 'end' : 'middle'}>{windowLabel(tick)}</text>{/each}
			<text class="axis-caption" x={(62 + historyRight) / 2} y="336" text-anchor="middle">Survey window</text>
		</svg>
	{:else}
		<div class="relationship-heading"><span>Each dot is a country</span><b>{windowLabel(year)}</b></div>
		<svg class="relationship-chart" {width} height={relationshipHeight} role="img" aria-label={`Income and life evaluation across ${relationshipPoints.length} countries in ${windowLabel(year)}. ${tracks.map((track) => track.country.name).join(' and ')} highlighted.`}>
			<desc>GDP per person, adjusted for purchasing power, is on a logarithmic horizontal axis. Life evaluation is on a 0 to 10 vertical axis. All points use the same survey-window ending year. {showReadout ? 'Current highlighted-country values are listed below.' : 'Country values are shown in the surrounding story.'}</desc>
			<text class="plot-title" x="0" y="15">Life evaluation · 0–10</text>
			{#each [0, 2, 4, 6, 8, 10] as tick}<line class="grid" x1="62" x2={relationRight} y1={relationY(tick)} y2={relationY(tick)} /><text class="tick" x="51" y={relationY(tick)} dy=".34em" text-anchor="end">{tick}</text>{/each}
			{#each relationTicks as tick}<line class="vertical-grid" x1={relationX(tick)} x2={relationX(tick)} y1={relationTop} y2={relationBottom} /><text class="tick x-tick" x={relationX(tick)} y={relationBottom + 25} text-anchor="middle">{money(tick)}</text>{/each}
			{#if relationMedianGdp != null && relationMedianLadder != null}
				<line class="median-guide" x1={relationX(relationMedianGdp)} x2={relationX(relationMedianGdp)} y1={relationTop} y2={relationBottom} />
				<line class="median-guide" x1="62" x2={relationRight} y1={relationY(relationMedianLadder)} y2={relationY(relationMedianLadder)} />
				<text class="median-label" x={relationX(relationMedianGdp) + 5} y={relationBottom - 7}>Median GDP</text>
				<text class="median-label" x="67" y={relationY(relationMedianLadder) - 6}>Median life evaluation</text>
			{/if}
			{#each relationshipPoints as point (point.country.whrName)}
				{#if !tracks.some((track) => track.country.whrName === point.country.whrName)}<circle class="context-dot" cx={relationX(point.gdp)} cy={relationY(point.ladder)} r="3.5"><title>{point.country.name} · {windowLabel(year)}: GDP per person {formatGdp(point.gdp)} PPP; life evaluation {formatScore(point.ladder)} out of 10.</title></circle>{/if}
			{/each}
			{#each highlights as track}
				{#if storyIdentity && track.country.whrName === country.whrName}
					<g data-story-marker="snapshot" data-story-country={country.whrName} transform={`translate(${relationX(track.gdp!)} ${relationY(track.ladder!)})`} style:opacity={identityInFlight ? 0 : 1}>
						<title>{pointTitle(country, track.point)}</title>
						<CountryBadge {country} {year} size={IDENTITY_SIZE} x={-IDENTITY_SIZE / 2} y={-IDENTITY_SIZE / 2} />
					</g>
				{:else}<circle class="highlight-ring" cx={relationX(track.gdp!)} cy={relationY(track.ladder!)} r="10.5" fill={track.color} /><circle class="highlight-dot" cx={relationX(track.gdp!)} cy={relationY(track.ladder!)} r="6.5" fill={track.color}><title>{pointTitle(track.country, track.point)}</title></circle>{/if}
			{/each}
			{#each relationLabels as label}
				{@const leader = relationLeader(label)}
				<line class="label-leader" x1={leader.x1} y1={leader.y1} x2={leader.x2} y2={leader.y2} stroke={label.track.color} />
				<text class="direct-label" x={label.x} y={label.y + 13} fill={label.track.color}>{#each label.lines as line, index}<tspan x={label.x} dy={index ? 17 : 0}>{line}</tspan>{/each}</text>
			{/each}
			{#if !relationshipPoints.length}<text class="empty-chart" x={(62 + relationRight) / 2} y={(relationTop + relationBottom) / 2} text-anchor="middle">No paired observations in this window</text>{/if}
			<text class="axis-caption" x={(62 + relationRight) / 2} y="391" text-anchor="middle">GDP per person · PPP · logarithmic scale</text>
		</svg>
	{/if}

	{#if showReadout}
		<div class="current-values" aria-label={`Country values for ${windowLabel(year)}`}>
			{#each current as track}
				<div class="value-row">
					<span class="country-name"><i style={`--country-color:${track.color}`} class:dashed={track.dashed}></i>{track.country.name}</span>
					<span class="metric-value"><strong>{formatGdp(track.gdp)}</strong>{#if track.gdp != null}<small>PPP</small>{/if}</span>
					<span class="metric-value"><strong>{formatScore(track.ladder)}</strong>{#if track.ladder != null}<small>/ 10</small>{/if}</span>
				</div>
			{/each}
		</div>
	{/if}
	<p class="chart-note">{#if mode === 'history'}Shared time axis · gaps are missing observations{:else}{relationshipPoints.length} countries with paired observations{/if}</p>
	<details class="measurement-notes">
		<summary>About these measurements</summary>
		<p>Life evaluation uses a 0–10 scale. Survey labels show three-year windows; income uses the matching year record. GDP per person is adjusted for purchasing power parity (PPP).{#if storyIdentity} Country markers have a fixed size here; positions show the values.{/if}</p>
		{#if mode === 'history'}<p>Income uses a linear scale shared by the compared countries. Both plots use the same time axis; missing observations remain gaps.</p>{:else}<p>Income uses a logarithmic scale. {storyIdentity ? 'Context dots have the same size.' : 'Each dot has the same size.'} {universe.length - relationshipPoints.length} countries without both measurements in this window are omitted.</p>{/if}
	</details>
</div>

<style>
	.journey-charts { width: 100%; min-width: 0; color: #15314A; font-family: Arial, Helvetica, sans-serif; font-size: 16px; }
	.timeline { display: flex; align-items: center; gap: 22px; margin: 0 0 27px; }
	button, input { font: inherit; }
	.play { flex-shrink: 0; min-width: 115px; min-height: 42px; padding: 9px 15px; border: 1px solid #BAD9D2; border-radius: 9px; background: #F0F8F5; color: #087D73; font-size: 14px; font-weight: 700; cursor: pointer; }
	.play:hover:not(:disabled) { background: #E4F2ED; border-color: #8DBDB1; }
	.play:disabled { opacity: .5; cursor: default; }
	button:focus-visible, input:focus-visible { outline: 3px solid #2A78D6; outline-offset: 4px; }
	.year-control { display: flex; flex: 1; align-items: center; gap: 21px; min-width: 0; }
	.year-control > span { color: #748491; font-size: 12px; flex-shrink: 0; }
	.year-control b { display: block; margin-top: 4px; color: #183D54; font-size: 17px; font-weight: 700; font-variant-numeric: tabular-nums; }
	.year-control input { min-width: 50px; width: 100%; margin: 0; accent-color: #098B80; cursor: pointer; }
	svg { display: block; width: 100%; max-width: 100%; background: #FFFFFF; overflow: visible; }
	.plot-title { fill: #193A50; font-size: 16px; font-weight: 700; }
	.plot-unit { fill: #84939F; font-size: 12px; }
	.grid { stroke: #E6EDEF; stroke-width: 1; }
	.vertical-grid { stroke: #EDF2F4; stroke-width: 1; }
	.median-guide { stroke: #D96B5F; stroke-width: 1.5; stroke-dasharray: 5 4; opacity: .85; }
	.median-label { fill: #B5524A; font-size: 11px; font-weight: 700; paint-order: stroke; stroke: white; stroke-width: 3px; }
	.tick { fill: #7A8E9A; font-size: 14px; font-variant-numeric: tabular-nums; }
	.x-tick { font-size: 12px; }
	.time-guide { stroke: #6D8693; stroke-width: 1; stroke-dasharray: 3 4; opacity: .5; }
	.history-line { fill: none; stroke-width: 2.8; stroke-linecap: round; stroke-linejoin: round; }
	.current-marker { fill: #FFFFFF; stroke-width: 3; }
	.direct-label { font-size: 14px; font-weight: 700; paint-order: stroke; stroke: white; stroke-width: 4px; stroke-linejoin: round; }
	.label-leader { stroke-width: 1; opacity: .5; }
	.axis-caption { fill: #67808E; font-size: 14px; }
	.empty-chart { fill: #8796A3; font-size: 14px; }
	.relationship-heading { display: flex; justify-content: space-between; align-items: baseline; margin: 0 0 21px; color: #6F8491; font-size: 14px; }
	.relationship-heading b { color: #244457; font-size: 16px; font-variant-numeric: tabular-nums; }
	.context-dot { fill: #AABFC8; opacity: .64; stroke: #FFFFFF; stroke-width: .8; }
	.highlight-ring { opacity: .14; }
	.highlight-dot { stroke: white; stroke-width: 2; }
	.current-values { margin-top: 17px; padding-top: 13px; border-top: 1px solid #E4ECEF; }
	.value-row { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr) minmax(0, .8fr); gap: 16px; align-items: baseline; }
	.value-row + .value-row { margin-top: 10px; }
	.country-name { display: flex; align-items: center; gap: 9px; font-weight: 700; font-size: 14px; line-height: 1.45; overflow-wrap: anywhere; }
	.country-name i { width: 23px; border-top: 3px solid var(--country-color); flex-shrink: 0; }
	.country-name i.dashed { border-top-style: dashed; }
	.metric-value { display: flex; flex-wrap: wrap; align-items: baseline; gap: 5px; min-width: 0; }
	.metric-value strong { color: #17394F; font-size: 14px; line-height: 1.45; font-weight: 600; font-variant-numeric: tabular-nums; }
	.metric-value small { color: #81929D; font-size: 12px; font-weight: 400; }
	.chart-note { color: #7A8E9A; font-size: 14px; line-height: 1.6; margin: 15px 0 0; }
	.measurement-notes { margin-top: 8px; color: #7A8E9A; font-size: 14px; line-height: 1.6; }
	.measurement-notes summary { cursor: pointer; }
	.measurement-notes summary:focus-visible { outline: 3px solid #2A78D6; outline-offset: 4px; }
	.measurement-notes p { margin: 9px 0 0; max-width: 84ch; }
	@media (max-width: 600px) { .timeline { gap: 13px; margin-bottom: 25px; } .play { min-width: 99px; padding: 9px 11px; } .year-control { gap: 14px; } .year-control b { font-size: 16px; } .plot-title { font-size: 15px; } .value-row { gap: 8px; } .country-name { gap: 6px; } .country-name i { width: 17px; } }
	@media (max-width: 390px) { .year-control { align-items: stretch; flex-direction: column; gap: 8px; } .year-control > span { display: flex; justify-content: space-between; align-items: baseline; gap: 7px; } .year-control b { margin-top: 0; } }
	@media (prefers-reduced-motion: reduce) { *, *::before, *::after { transition: none !important; animation: none !important; } }
</style>
