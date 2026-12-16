<script lang="ts">
	import * as d3 from 'd3';
	import { onDestroy, onMount, untrack } from 'svelte';
	import { pairInsight, score, dollars } from './storyData';
	import CountryBadge from './CountryBadge.svelte';
	import type { Country, Point } from '../explorer/types';
	import { money, windowLabel, pairedSurveyWindow } from '../explorer/util';

	let { country, comparison = null, mode, year = 2025, onyear, oncompare, countries = [], years = [], showReadout = true, storyIdentity = false, identityInFlight = false }: {
		country: Country;
		comparison?: Country | null;
		mode: 'history' | 'relationship' | 'linked';
		oncompare?: (name: string) => void;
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
	const CORAL = '#BD512F';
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
	let containerWidth = $state(900);
	let linked = $derived(mode === 'linked');
	let split = $derived(linked && containerWidth >= 538);
	let width = $derived(split ? Math.floor((containerWidth - 36) / 2) : containerWidth);
	let preview = $state<number | null>(null);
	let shownYear = $derived(preview ?? year);
	let hover = $state<Country | null>(null);
	let tip = $state<{x: number; y: number; title: string; lines: string[]} | null>(null);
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
	let yearIndex = $derived(Math.max(0, timelineYears.indexOf(shownYear)));
	let current = $derived(tracks.map((track) => ({
		...track,
		point: track.records.get(shownYear),
		gdp: metricValue(track.records.get(shownYear), 'gdp'),
		ladder: metricValue(track.records.get(shownYear), 'ladder')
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
		clearPreview();
		const previous = year;
		year = next;
		onyear?.(next);
		moveIdentity(previous, next, animate);
	}
	function togglePlay() {
		clearPreview();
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
		void comparison?.whrName;
		clearPreview();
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
	let outsideLabels = $derived(!linked && width >= 640);
	let showGap = $derived(linked && tracks.length === 2 && width >= 390);
	let historyRight = $derived(Math.max(160, width - (showGap ? 96 : outsideLabels ? Math.min(204, Math.max(125, Math.max(...tracks.map((t) => t.country.name.length)) * 7.2 + 18)) : 20)));
	let historyX = $derived(d3.scaleLinear().domain(firstYear === lastYear ? [firstYear - 0.5, lastYear + 0.5] : [firstYear, lastYear]).range([62, historyRight]));
	let maxGdp = $derived(d3.max(tracks.flatMap((track) => fullYears.map((y) => metricValue(track.records.get(y), 'gdp')).filter((v): v is number => v != null))) ?? 1);
	function focusedDomain(metric: Metric) {
		const values = tracks.flatMap(t => [...t.records.values()].map(p => metricValue(p, metric)).filter((n): n is number => n !== null));
		if (!values.length) return metric === 'gdp' ? [0, 10000] : [0, 10];
		const low = Math.min(...values), high = Math.max(...values);
		const pad = Math.max((high - low) * .12, metric === 'gdp' ? 500 : .2);
		return [Math.max(0, low - pad), Math.min(metric === 'gdp' ? Infinity : 10, high + pad)];
	}
	let gdpY = $derived(d3.scaleLinear().domain(linked ? focusedDomain('gdp') : [0, maxGdp * 1.08]).nice(3).range([panels[0].bottom, panels[0].top]));
	let happinessY = $derived(d3.scaleLinear().domain(linked ? focusedDomain('ladder') : [0, 10]).range([panels[1].bottom, panels[1].top]));
	let historyIdentity = $derived.by(() => {
		const value = metricValue(tracks[0].records.get(year), 'ladder');
		if (preview !== null) {
			const target = metricValue(tracks[0].records.get(preview), 'ladder');
			return target == null ? null : { x:historyX(preview), y:happinessY(target) };
		}
		if (value == null || year < firstYear || year > lastYear) return null;
		if (identityMotion?.country === country.whrName && identityMotion.toYear === year) {
			const m = identityMotion;
			return { x: historyX(m.fromYear + (m.toYear - m.fromYear) * m.progress), y: happinessY(m.fromValue + (m.toValue - m.fromValue) * m.progress) };
		}
		return { x: historyX(year), y: happinessY(value) };
	});
	let historyTicks = $derived.by(() => {
		if (timelineYears.length <= 1) return timelineYears;
		const count = historyRight < 397 ? 3 : 5;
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

	let relationshipHeight = $derived(linked ? historyHeight : 400);
	const relationTop = 32;
	let relationBottom = $derived(relationshipHeight - 78);
	let relationRight = $derived(Math.max(180, width - 24));
	let universe = $derived([...new Map([...countries, country, ...(comparison ? [comparison] : [])].map((c) => [c.whrName, c])).values()]);
	let survey = $derived(pairedSurveyWindow(universe, shownYear));
	let relationshipPoints = $derived(survey.points);
	let relationMedianGdp = $derived(survey.medianGdp);
	let relationMedianLadder = $derived(survey.medianLadder);
	let relationDomain = $derived.by(() => {
		// Keep coordinates stable across all windows during playback.
		if (linked) return [800, 170000] as [number,number];
		const min = d3.min(relationshipPoints, (point) => point.gdp) ?? 700;
		const max = d3.max(relationshipPoints, (point) => point.gdp) ?? 150000;
		return [Math.max(1, min * 0.8), Math.max(min * 1.5, max * 1.15)] as [number, number];
	});
	let relationX = $derived(d3.scaleLog().domain(relationDomain).range([62, relationRight]));
	let relationY = $derived(d3.scaleLinear().domain([0, 10]).range([relationBottom, relationTop]));
	let relationTicks = $derived((width < 425 ? [1000, 10000, 100000] : [500, 1000, 3000, 10000, 30000, 100000, 300000]).filter((v) => v >= relationDomain[0] && v <= relationDomain[1]));
	let highlights = $derived(current.filter((track) => track.gdp != null && track.ladder != null));
	const overlaps = (a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }) =>
		a.x < b.x + b.width + 6 && a.x + a.width + 6 > b.x && a.y < b.y + b.height + 5 && a.y + a.height + 5 > b.y;
	let relationLabels = $derived.by(() => {
		const placed: PositionedLabel[] = [];
		const highlightedPoints = highlights.map((track) => ({ x: relationX(track.gdp!), y: relationY(track.ladder!) }));
		// Prefer open space, keeping both survey medians clear of the country names.
		const obstacles = relationshipPoints.map(p => ({
			x: relationX(p.gdp) - 3, y: relationY(p.ladder) - 3, width: 6, height: 6
		}));
		if (relationMedianGdp != null && relationMedianLadder != null) {
			obstacles.push(
				{ x: relationX(relationMedianGdp), y: relationTop, width: 1, height: relationBottom - relationTop },
				{ x: 62, y: relationY(relationMedianLadder), width: relationRight - 62, height: 1 }
			);
		}
		for (const [index, track] of highlights.entries()) {
			const px = relationX(track.gdp!);
			const py = relationY(track.ladder!);
			const lines = wrapName(track.country.name, width < 500 ? 17 : 25);
			const labelWidth = Math.min(relationRight - 70, Math.max(...lines.map((line) => line.length)) * 7.5 + 4);
			const labelHeight = lines.length * 17;
			const candidates = [
				...[48,74].flatMap(d => [px + 18, px - labelWidth - 18].flatMap(x => [
					{x,y:py-labelHeight-d},{x,y:py+d}
				])),
				{ x: px + 12, y: py - labelHeight - 9 }, { x: px - labelWidth - 12, y: py - labelHeight - 9 },
				{ x: px + 12, y: py + 11 }, { x: px - labelWidth - 12, y: py + 11 },
				{ x: px - labelWidth / 2, y: py - labelHeight - 16 }, { x: px - labelWidth / 2, y: py + 17 }
			].map((candidate) => ({ ...candidate, width: labelWidth, height: labelHeight }));
			const ranked = candidates.map(box => ({
				box, cost: obstacles.filter(other => overlaps(box, other)).length * 32 + Math.abs(box.y + labelHeight/2 - py)
			})).sort((a, b) => a.cost - b.cost);
			const chosen = ranked.map(entry => entry.box).find((candidate) => candidate.x >= 65 && candidate.x + candidate.width <= relationRight - 2 && candidate.y >= relationTop + 2 && candidate.y + candidate.height <= relationBottom - 2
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

	function clearPreview() {
		preview = null;
		tip = null;
		hover = null;
	}
	function tooltip(event: PointerEvent, title: string, lines: string[]) {
		const x = Math.max(6, event.clientX + 260 > window.innerWidth ? event.clientX - 258 : event.clientX + 14);
		const y = Math.max(6, event.clientY < 152 ? event.clientY + 15 : event.clientY - 139);
		tip = { x, y, title, lines };
	}
	function inspectTime(event: PointerEvent, pin = false) {
		if (playing && !pin) return;
		const [x] = d3.pointer(event, event.currentTarget);
		const near = timelineYears[d3.bisectCenter(timelineYears, historyX.invert(x))];
		if (pin) { stop(); setYear(near); }
		preview = near;
		tooltip(event, windowLabel(near) + ' · GDP / happiness', tracks.map(t => {
			const p = t.records.get(near);
			return `${t.country.name} · ${p ? (p.gdp ? dollars(p.gdp) : 'No GDP') + ' / ' + score(p.ladder) : 'No survey'}`;
		}));
	}
	function inspectPoint(event: PointerEvent, pin = false) {
		const [x,y] = d3.pointer(event, event.currentTarget);
		const d = (p: {gdp:number; ladder:number}) => Math.hypot(relationX(p.gdp)-x,relationY(p.ladder)-y);
		const p = d3.least(relationshipPoints, point => {
			const distance = d(point);
			return distance <= 8 && tracks.some(t => t.country.whrName === point.country.whrName) ? distance - 10 : distance;
		});
		if (!p || d(p)>13) { clearPreview(); return; }
		if (pin && linked && oncompare && country.whrName !== p.country.whrName) {
			stop(); clearPreview(); oncompare(p.country.whrName); return;
		}
		if (playing) return;
		hover = p.country;
		tooltip(event, p.country.name + ' · ' + windowLabel(shownYear), [
			'GDP per person   ' + dollars(p.gdp), 'Happiness   ' + score(p.ladder) + ' / 10',
			...(linked && !tracks.some(t=>t.country.whrName===p.country.whrName) ? ['Click to compare'] : [])
		]);
	}
	let hoverPoint = $derived(relationshipPoints.find(p=>p.country.whrName===hover?.whrName));
	let focusTrack = $derived(tracks.find(t=>t.country.whrName===hover?.whrName));
	function metricText(metric: Metric, value: number | null) {
		if (value === null) return '—';
		return metric === 'gdp' ? dollars(value) : value > 0 && value < .005 ? '<0.01' : score(value);
	}
</script>

<svelte:window onscroll={clearPreview} onblur={clearPreview} />
<div class="journey-charts" class:linked>
	{#if mode !== 'relationship'}
		<div class="timeline">
			{#if linked}
				<div class="keys">
					{#each tracks as track}
						<span style:color={track.dashed ? CORAL : '#066f66'}><i class:diamond={track.dashed}></i>{track.country.name}</span>
					{/each}
				</div>
			{/if}
			<button class="play" onclick={togglePlay} disabled={timelineYears.length < 2} aria-pressed={playing}>{playing ? 'Pause' : 'Play timeline'}</button>
			<label class="year-control"><span>Survey window <b>{windowLabel(shownYear)}</b></span><input type="range" min="0" max={Math.max(0, timelineYears.length - 1)} step="1" value={yearIndex} disabled={timelineYears.length < 2} aria-label="Survey window" aria-valuetext={windowLabel(shownYear)} oninput={(event) => { stop(); setYear(timelineYears[+event.currentTarget.value]); }} /></label>
		</div>
	{/if}
	<div class="plots" class:compact={split && width < 355} class:split bind:clientWidth={containerWidth}>
	{#if mode !== 'relationship'}
		<svg class="history-chart" onpointermove={e=>inspectTime(e)} onpointerleave={clearPreview} onpointerup={e=>{if(e.button===0) inspectTime(e,true)}} {width} height={historyHeight} role="img" aria-label={`Income and life-evaluation histories for ${tracks.map((track) => track.country.name).join(' and ')}. Both charts share a time axis. The marked survey window is ${windowLabel(shownYear)}.`}>
			<desc>GDP per person uses purchasing power parity and a shared linear scale. Life evaluation is scored from 0 to 10. {linked ? 'The time plots zoom to the observed range for the pair.' : ''} Teal is {country.name}{comparison && comparison.whrName !== country.whrName ? `; the dashed coral line is ${comparison.name}` : ''}. Gaps represent missing observations. {storyIdentity ? 'The fixed-size country marble follows adjacent observed happiness segments during playback; values remain reported survey-window observations.' : ''} {showReadout ? 'Current values are listed below.' : 'Country values are shown in the surrounding story.'}</desc>
			{#each panels as panel}
				<text class="plot-title" x="0" y={panel.top - 23}>{linked ? (panel.metric==='gdp' ? 'GDP per person' : 'Happiness / 10') : panel.title}</text>
				{#if linked}
					{#each current as track,j}
						<text class="metric-read" fill={track.dashed ? CORAL : '#066f66'} x={width-3-(current.length-1-j)*97} y={panel.top - (width < 388 ? 7 : 22)} text-anchor="end">{track.dashed ? '◆' : '●'} {metricText(panel.metric,track[panel.metric])}</text>
					{/each}
				{:else}<text class="plot-unit" x={width} y={panel.top - (width < 420 ? 8 : 23)} text-anchor="end">{panel.unit}</text>{/if}
				{#each panel.metric === 'gdp' ? gdpY.ticks(3) : linked ? happinessY.ticks(3) : [0, 5, 10] as tick}
					<line class="grid" x1="62" x2={historyRight} y1={historyY(panel.metric)(tick)} y2={historyY(panel.metric)(tick)} />
					<text class="tick" x="51" y={historyY(panel.metric)(tick)} dy=".34em" text-anchor="end">{panel.metric === 'gdp' ? (tick >= 10000 && tick % 1000 ? '$'+tick/1000+'k' : money(tick)) : tick}</text>
				{/each}
				{#if shownYear >= firstYear && shownYear <= lastYear}<line class="time-guide" x1={historyX(shownYear)} x2={historyX(shownYear)} y1={panel.top} y2={panel.bottom} />{/if}
				{#each tracks as track}
					<path class="history-line" opacity={focusTrack && focusTrack!==track ? 0.23 : 1} d={historyPath(track, panel.metric)} stroke={track.color} stroke-dasharray={track.dashed ? '7 4' : undefined} />
					{#each fullYears as observationYear}
						{@const value = metricValue(track.records.get(observationYear), panel.metric)}
						{#if value != null}<circle cx={historyX(observationYear)} cy={historyY(panel.metric)(value)} r="2.2" fill={track.color} />{/if}
					{/each}
					{@const now = metricValue(track.records.get(shownYear), panel.metric)}
					{#if now != null && shownYear >= firstYear && shownYear <= lastYear}
						{#if track.dashed}
							<rect x="-4" y="-4" width="8" height="8" rx="1" transform={`translate(${historyX(shownYear)} ${historyY(panel.metric)(now)}) rotate(45)`} fill={track.color} stroke="white"/>
						{:else if !storyIdentity || panel.metric !== 'ladder'}
							<circle class="current-marker" cx={historyX(shownYear)} cy={historyY(panel.metric)(now)} r="5.7" stroke={track.color}/>
						{/if}
					{/if}
				{/each}
				{@const left = current[0][panel.metric]}
				{@const right = current[1]?.[panel.metric]}
				{#if showGap && left != null && right != null}
					{@const ya = historyY(panel.metric)(left)}
					{@const yb = historyY(panel.metric)(right)}
					{@const center = Math.max(panel.top+14, Math.min(panel.bottom-16, (ya+yb)/2))}
					<g transform={`translate(${historyRight+15},0)`}>
						<line x1="0" x2="0" y1={ya} y2={yb} stroke="#617e89"/>
						<line x1="-4" x2="4" y1={ya} y2={ya} stroke={TEAL} stroke-width="2"/>
						<line x1="-4" x2="4" y1={yb} y2={yb} stroke={CORAL} stroke-width="2"/>
						<text class="plot-unit" x="11" y={center-5}>Gap</text>
						<text class="gap-value" x="11" y={center+14}>{metricText(panel.metric,Math.abs(left-right))}{panel.metric==='ladder'?' pts':''}</text>
					</g>
				{/if}
				{#each !outsideLabels ? [] : panel.metric === 'gdp' ? incomeLabels : happinessLabels as label}
					<line class="label-leader" x1={label.px + (outsideLabels ? 4 : -4)} y1={label.py} x2={outsideLabels ? historyRight + 8 : historyRight - 4} y2={label.y - 4} stroke={label.track.color} />
					<text class="direct-label" x={outsideLabels ? historyRight + 12 : historyRight - 4} y={label.y} text-anchor={outsideLabels ? 'start' : 'end'} fill={label.track.color}><title>{label.track.country.name}: last available observation {windowLabel(label.endYear)}</title>{#each label.lines as line, index}<tspan x={outsideLabels ? historyRight + 12 : historyRight - 4} dy={index ? 16 : 0}>{line}</tspan>{/each}</text>
				{/each}
				{#if tracks.every((track) => fullYears.every((year) => metricValue(track.records.get(year), panel.metric) == null))}<text class="empty-chart" x={(62 + historyRight) / 2} y={(panel.top + panel.bottom) / 2} text-anchor="middle">No {panel.metric === 'gdp' ? 'income' : 'life-evaluation'} observations</text>{/if}
				{#if storyIdentity && panel.metric === 'ladder' && historyIdentity}
					<g data-story-marker="history" data-story-country={country.whrName} transform={`translate(${historyIdentity.x} ${historyIdentity.y})`} style:opacity={identityInFlight ? 0 : 1}>
						<CountryBadge {country} {year} size={IDENTITY_SIZE} x={-IDENTITY_SIZE / 2} y={-IDENTITY_SIZE / 2} />
					</g>
				{/if}
			{/each}
			{#each historyTicks as tick}<text class="tick x-tick" x={historyX(tick)} y="311" text-anchor={!outsideLabels && !showGap && width >= 330 && tick === lastYear ? 'end' : 'middle'}>{width < 330 ? tick : windowLabel(tick)}</text>{/each}
			<text class="axis-caption" x={(62 + historyRight) / 2} y="336" text-anchor="middle">{width < 330 ? 'Survey window ending year' : linked ? 'Three-year survey windows' : 'Survey window'}</text>
		</svg>
	{/if}
	{#if mode !== 'history'}
		{#if !linked}<div class="relationship-heading"><span>Each dot is a country</span><b>{windowLabel(shownYear)}</b></div>
		{/if}
		<svg class="relationship-chart" onpointermove={e=>inspectPoint(e)} onpointerleave={clearPreview} onpointerup={e=>{if(e.button===0) inspectPoint(e,true)}} {width} height={relationshipHeight} role="img" aria-label={`Income and life evaluation across ${relationshipPoints.length} countries in ${windowLabel(shownYear)}. ${tracks.map((track) => track.country.name).join(' and ')} highlighted.`}>
			<desc>GDP per person, adjusted for purchasing power, is on a logarithmic horizontal axis. Life evaluation is on a 0 to 10 vertical axis. All points use the same survey-window ending year. {#if relationMedianGdp != null && relationMedianLadder != null}Dashed guides mark median GDP {dollars(relationMedianGdp)} and median life evaluation {score(relationMedianLadder)}.{/if} {showReadout ? 'Current highlighted-country values are listed below.' : 'Country values are shown in the surrounding story.'}</desc>
			<text class="plot-title" x="0" y="15">Happiness · 0–10</text>
			{#if linked}<text class="plot-unit" x={width-4} y="15" text-anchor="end">{relationshipPoints.length} countries</text>{/if}
			{#each [0, 2, 4, 6, 8, 10] as tick}<line class="grid" x1="62" x2={relationRight} y1={relationY(tick)} y2={relationY(tick)} /><text class="tick" x="51" y={relationY(tick)} dy=".34em" text-anchor="end">{tick}</text>{/each}
			{#each relationTicks as tick}<line class="vertical-grid" x1={relationX(tick)} x2={relationX(tick)} y1={relationTop} y2={relationBottom} /><text class="tick x-tick" x={relationX(tick)} y={relationBottom + 25} text-anchor="middle">{money(tick)}</text>{/each}
			{#if relationMedianGdp != null && relationMedianLadder != null}
				<line class="median-guide" x1={relationX(relationMedianGdp)} x2={relationX(relationMedianGdp)} y1={relationTop} y2={relationBottom} />
				<line class="median-guide" x1="62" x2={relationRight} y1={relationY(relationMedianLadder)} y2={relationY(relationMedianLadder)} />
				<g class="median-key" transform={`translate(${width / 2}, ${relationshipHeight - 8})`}>
					<line class="median-guide" x1={width < 350 ? -111 : -154} x2={width < 350 ? -91 : -134} y1="-4" y2="-4"/>
					<text class="median-label" text-anchor="middle" x="14">
						{#if width < 350}Medians · {dollars(relationMedianGdp)} GDP · {score(relationMedianLadder)}/10
						{:else}Median GDP {dollars(relationMedianGdp)} · Median life evaluation {score(relationMedianLadder)}{/if}
					</text>
				</g>
			{/if}
			{#each relationshipPoints as point (point.country.whrName)}
				{#if !tracks.some((track) => track.country.whrName === point.country.whrName)}
					<circle class="context-dot" cx={relationX(point.gdp)} cy={relationY(point.ladder)} r="3.5" aria-label={`${point.country.name} · ${windowLabel(shownYear)} · GDP per person ${formatGdp(point.gdp)} PPP · happiness ${formatScore(point.ladder)} out of 10`} />
				{/if}
			{/each}
			{#if highlights.length===2}
				<line class="gap-line" x1={relationX(highlights[0].gdp!)} y1={relationY(highlights[0].ladder!)} x2={relationX(highlights[1].gdp!)} y2={relationY(highlights[1].ladder!)} />
			{/if}
			{#each highlights as track}
				{#if storyIdentity && track.country.whrName === country.whrName}
					<g data-story-marker="snapshot" data-story-country={country.whrName} transform={`translate(${relationX(track.gdp!)} ${relationY(track.ladder!)})`} style:opacity={identityInFlight ? 0 : 1}>
						<CountryBadge {country} {year} size={IDENTITY_SIZE} x={-IDENTITY_SIZE / 2} y={-IDENTITY_SIZE / 2} />
					</g>
				{:else}
					{@const cx = relationX(track.gdp!)}
					{@const cy = relationY(track.ladder!)}
					<circle class="highlight-ring" {cx} {cy} r="12" fill={track.color} />
					{#if track.dashed}
						<rect class="highlight-dot" x={cx-5} y={cy-5} width="10" height="10" rx="1" transform={`rotate(45 ${cx} ${cy})`} fill={track.color}/>
					{:else}
						<circle class="highlight-dot" {cx} {cy} r="8" fill={track.color}/>
					{/if}
				{/if}
			{/each}
			{#each relationLabels as label}
				{@const leader = relationLeader(label)}
				<line class="label-leader" x1={leader.x1} y1={leader.y1} x2={leader.x2} y2={leader.y2} stroke={label.track.color} />
				<text class="direct-label" x={label.x} y={label.y + 13} fill={label.track.color}>{#each label.lines as line, index}<tspan x={label.x} dy={index ? 17 : 0}>{line}</tspan>{/each}</text>
			{/each}
			{#if hoverPoint}<circle class="inspecting" cx={relationX(hoverPoint.gdp)} cy={relationY(hoverPoint.ladder)} r="10" />{/if}
			{#if !relationshipPoints.length}<text class="empty-chart" x={(62 + relationRight) / 2} y={(relationTop + relationBottom) / 2} text-anchor="middle">No paired observations in this window</text>{/if}
			<text class="axis-caption" x={(62 + relationRight) / 2} y={relationshipHeight - 30} text-anchor="middle">GDP per person · PPP · log scale</text>
		</svg>
	{/if}

	</div>
	{#if linked}
		<div class="finding">
			<b>{windowLabel(shownYear)}</b>
			<span>{comparison ? pairInsight(country, comparison, shownYear) : 'Select a dot or choose another country to compare.'}</span>
		</div>
		<p class="guide">Hover a line to preview a window, click to hold it. Select a dot to change the comparison. Gaps mark missing data.</p>
	{:else if showReadout}
		<div class="current-values" aria-label={`Country values for ${windowLabel(shownYear)}`}>
			{#each current as track}
				<div class="value-row">
					<span class="country-name"><i style={`--country-color:${track.color}`} class:dashed={track.dashed}></i>{track.country.name}</span>
					<span class="metric-value"><strong>{formatGdp(track.gdp)}</strong>{#if track.gdp != null}<small>PPP</small>{/if}</span>
					<span class="metric-value"><strong>{formatScore(track.ladder)}</strong>{#if track.ladder != null}<small>/ 10</small>{/if}</span>
				</div>
			{/each}
		</div>
	{/if}
	{#if !linked}<p class="chart-note">{#if mode === 'history'}Shared time axis · gaps are missing observations{:else}{relationshipPoints.length} countries with paired observations{/if}</p>
	<details class="measurement-notes">
		<summary>About these measurements</summary>
		<p>Life evaluation uses a 0–10 scale. Survey labels show three-year windows; income uses the matching year record. GDP per person is adjusted for purchasing power parity (PPP).{#if storyIdentity} Country markers have a fixed size here; positions show the values.{/if}</p>
		{#if mode === 'history'}<p>Income uses a linear scale shared by the compared countries. Both plots use the same time axis; missing observations remain gaps.</p>{:else}<p>Income uses a logarithmic scale. {storyIdentity ? 'Context dots have the same size.' : 'Each dot has the same size.'} {universe.length - relationshipPoints.length} countries without both measurements in this window are omitted.</p>{/if}
	</details>{/if}
	{#if tip}
		<div class="story-tip" role="tooltip" style:left={tip.x+'px'} style:top={tip.y+'px'}>
			<b>{tip.title}</b>
			{#each tip.lines as row}<span>{row}</span>{/each}
		</div>
	{/if}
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
	.median-guide { stroke: #B5524A; stroke-width: 1.3; stroke-dasharray: 4 4; opacity: .8; pointer-events: none; }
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

	.journey-charts.linked {width:auto;padding:16px 22px 12px;}
	.linked .timeline {border-bottom:1px solid #dce9e9;padding-bottom:14px;margin-bottom:18px;flex-wrap:wrap;gap:10px 18px;}
	.keys {display:flex;gap:8px 20px;flex-wrap:wrap;margin-right:auto;font-weight:600;font-size:15px}
	.keys span {display:inline-flex;align-items:center;gap:8px}
	.keys i {background:currentColor;width:10px;height:10px;border-radius:50%}
	.keys .diamond {border-radius:2px;transform:rotate(45deg)}
	.linked .year-control {max-width:355px;min-width:172px;gap:12px}
	.linked .play {border-radius:24px;min-height:36px;background:#08796f;color:white;border:0}
	.linked .play:hover {background:#15495a}
	.plots.split {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:36px;position:relative}
	.plots.split::after {content:'';position:absolute;left:50%;top:0;bottom:0;border-left:1px solid #e1eded}
	.split .history-chart {grid-column:2;grid-row:1}
	.split .relationship-chart {grid-column:1;grid-row:1}
	.linked .plots:not(.split) {display:flex;flex-direction:column-reverse;gap:22px}
	.plots.compact .plot-title {font-size:14px}
	.plots.compact .metric-read {font-size:13px}
	.plots.compact .direct-label {font-size:12px}
	.plots.compact .axis-caption {font-size:11px}
	.linked .tick {font-size:12px;fill:#526e7d}
	.linked .axis-caption {font-size:12px;fill:#526e7d}
	.plot-unit {fill:#586f7a}
	.metric-read {font-size:14px;font-weight:600;font-variant-numeric:tabular-nums}
	.history-chart,.relationship-chart {cursor:crosshair;touch-action:pan-y}
	.gap-value {font:600 13px Arial;fill:#174354}
	.gap-line {stroke:#456473;stroke-width:1.3;stroke-dasharray:3 3}
	.inspecting {stroke:#1c4455;stroke-width:1.6;fill:none;pointer-events:none}
	.finding {margin:14px -22px 0;display:flex;align-items:center;gap:16px;padding:14px 22px;background:#e9f6f2;color:#184a52;font:16px/1.45 Arial;min-height:50px}
	.finding b {flex:none;font:italic 20px Georgia;color:#06776d;border-right:1px solid #a6cfca;padding-right:16px}
	.guide {margin:10px 0 0;color:#52707b;font-size:13px;line-height:1.5}
	.story-tip {position:fixed;z-index:45;pointer-events:none;display:grid;gap:4px;width:min(240px,90vw);box-sizing:border-box;background:#183d4c;color:white;border-radius:10px;padding:11px 14px;font:13px/1.4 Arial;box-shadow:0 4px 18px #15344422;font-variant-numeric:tabular-nums}
	.story-tip b {font-size:14px}
	@media(min-width:575px) and (max-width:845px){
		.journey-charts.linked{padding:12px 13px}
		.finding {margin-inline:-13px;padding:10px 13px;gap:11px;font-size:14px}
		.keys{font-size:13px;gap:5px 12px}
		.linked .timeline{gap:8px 12px;margin-bottom:12px;padding-bottom:10px}
		.linked .play{font-size:13px;padding:8px 11px;min-width:102px}
	}
	@media(max-width:574px){.journey-charts.linked{padding-inline:10px}.finding{margin-inline:-10px;padding-inline:10px;flex-wrap:wrap;gap:6px}.keys{width:100%}}
</style>
