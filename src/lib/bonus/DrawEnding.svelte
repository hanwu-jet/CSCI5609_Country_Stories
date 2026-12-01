<script lang="ts">
	import { tick } from 'svelte';
	import { resolve } from '$app/paths';
	import type { ExplorerData, Point } from '../explorer/types';
	import { money, windowLabel } from '../explorer/util';

	let { data }: { data: ExplorerData } = $props();
	const choices = ['India', 'China', 'Costa Rica'];
	const firstYear = 2011;
	const cutoff = 2018;
	const lastYear = 2025;
	const allYears = Array.from({ length: lastYear - firstYear + 1 }, (_, i) => firstYear + i);
	const futureYears = allYears.filter((year) => year > cutoff);
	let countryName = $state('India');
	let anchors = $state<Record<number, number>>({});
	let revealed = $state(false);
	let drawing = $state(false);
	let width = $state(880);
	let resultElement: HTMLDivElement | undefined = $state();
	let sliderSummary: HTMLElement | undefined = $state();
	let previousPointer: { year: number; value: number } | null = null;
	const height = 272;
	const margin = { left: 44, right: 48, top: 34, bottom: 39 };
	let country = $derived(data.countries.find((c) => c.whrName === countryName || c.name === countryName) ?? null);
	let records = $derived(new Map((country?.series ?? []).map((p) => [p.y, p])));
	const validPoint = (p: Point | undefined): p is Point => !!p && Number.isFinite(p.ladder);
	let baseline = $derived(validPoint(records.get(cutoff)) ? records.get(cutoff)! : null);
	let final = $derived(validPoint(records.get(lastYear)) ? records.get(lastYear)! : null);
	let observedFuture = $derived(futureYears.map((year) => records.get(year)).filter(validPoint));
	let setCount = $derived(Object.keys(anchors).length);
	let canDraw = $derived(!!baseline && observedFuture.length > 0);
	let canReveal = $derived(canDraw && setCount >= 2);
	let incomeStart = $derived(records.get(cutoff)?.gdp);
	let incomeEnd = $derived(records.get(lastYear)?.gdp);
	let incomeGrowth = $derived(
		incomeStart != null && incomeEnd != null && Number.isFinite(incomeStart) && Number.isFinite(incomeEnd) && incomeStart > 0 && incomeEnd > 0
			? ((incomeEnd / incomeStart) - 1) * 100 : null
	);
	let plotRight = $derived(Math.max(margin.left + 100, width - margin.right));
	const plotBottom = height - margin.bottom;
	const x = (year: number) => margin.left + ((year - firstYear) / (lastYear - firstYear)) * (plotRight - margin.left);
	const y = (value: number) => plotBottom - (value / 10) * (plotBottom - margin.top);
	const clamp = (value: number) => Math.max(0, Math.min(10, value));
	const snap = (value: number) => Math.round(clamp(value) * 10) / 10;
	let xTicks = $derived(width < 580 ? [firstYear, cutoff, lastYear] : [firstYear, 2015, cutoff, 2022, lastYear]);

	// Only the user's anchors are interpolated. Missing observations never become data.
	function guess(year: number): number {
		if (!baseline) return 5;
		const points = [{ year: cutoff, value: baseline.ladder }, ...Object.entries(anchors).map(([year, value]) => ({ year: +year, value }))]
			.sort((a, b) => a.year - b.year);
		const after = points.find((p) => p.year >= year);
		if (!after) return points[points.length - 1].value;
		const before = points.filter((p) => p.year <= year).at(-1) ?? points[0];
		if (after.year === before.year) return before.value;
		return before.value + ((year - before.year) / (after.year - before.year)) * (after.value - before.value);
	}
	let predictions = $derived(futureYears.map((year) => ({ year, value: guess(year) })));
	let meanError = $derived(observedFuture.length ? observedFuture.reduce((sum, p) => sum + Math.abs(guess(p.y) - p.ladder), 0) / observedFuture.length : null);
	let forecastEnd = $derived(guess(lastYear));
	let endpointGap = $derived(final ? forecastEnd - final.ladder : null);
	let explorerLink = $derived(`${resolve('/explorer')}?view=trajectories&basis=change&compare=${encodeURIComponent(country?.whrName ?? countryName)}&country=${encodeURIComponent(country?.whrName ?? countryName)}`);

	function dataPath(years: number[]) {
		let path = '';
		let connected = false;
		for (const year of years) {
			const point = records.get(year);
			if (!validPoint(point)) { connected = false; continue; }
			path += `${connected ? 'L' : 'M'}${x(year)},${y(point.ladder)} `;
			connected = true;
		}
		return path;
	}
	let historyPath = $derived(dataPath(allYears.filter((year) => year <= cutoff)));
	let actualPath = $derived(dataPath(allYears.filter((year) => year >= cutoff)));
	let predictionPath = $derived(baseline ? `M${x(cutoff)},${y(baseline.ladder)} ` + predictions.map((p) => `L${x(p.year)},${y(p.value)}`).join(' ') : '');

	async function reset(restoreFocus = false) {
		anchors = {};
		revealed = false;
		drawing = false;
		previousPointer = null;
		if (restoreFocus) {
			await tick();
			sliderSummary?.focus({ preventScroll: true });
		}
	}
	function selectCountry(name: string) {
		if (countryName === name) return;
		countryName = name;
		reset();
	}
	function setGuess(year: number, value: number) {
		if (!canDraw || revealed || !Number.isFinite(value)) return;
		anchors = { ...anchors, [year]: snap(value) };
	}
	function pointFromPointer(event: PointerEvent) {
		const svg = event.currentTarget as SVGSVGElement;
		const bounds = svg.getBoundingClientRect();
		const px = (event.clientX - bounds.left) * (width / bounds.width);
		const py = (event.clientY - bounds.top) * (height / bounds.height);
		return {
			px, py,
			year: Math.max(cutoff + 1, Math.min(lastYear, Math.round(firstYear + ((px - margin.left) / (plotRight - margin.left)) * (lastYear - firstYear)))),
			value: snap(((plotBottom - py) / (plotBottom - margin.top)) * 10)
		};
	}
	function drawPoint(event: PointerEvent) {
		const point = pointFromPointer(event);
		const next = { ...anchors, [point.year]: point.value };
		if (previousPointer && previousPointer.year !== point.year) {
			const low = Math.min(previousPointer.year, point.year);
			const high = Math.max(previousPointer.year, point.year);
			for (let year = low; year <= high; year++) {
				const t = (year - previousPointer.year) / (point.year - previousPointer.year);
				next[year] = snap(previousPointer.value + t * (point.value - previousPointer.value));
			}
		}
		anchors = next;
		previousPointer = point;
	}
	function pointerDown(event: PointerEvent) {
		if (!canDraw || revealed || event.button !== 0) return;
		const point = pointFromPointer(event);
		if (point.px < x(cutoff) || point.px > plotRight + 12 || point.py < margin.top || point.py > plotBottom) return;
		event.preventDefault();
		(event.currentTarget as SVGSVGElement).setPointerCapture(event.pointerId);
		drawing = true;
		previousPointer = null;
		drawPoint(event);
	}
	function pointerMove(event: PointerEvent) {
		if (drawing && !revealed) drawPoint(event);
	}
	function pointerUp(event: PointerEvent) {
		drawing = false;
		previousPointer = null;
		const svg = event.currentTarget as SVGSVGElement;
		if (svg.hasPointerCapture(event.pointerId)) svg.releasePointerCapture(event.pointerId);
	}
	async function reveal() {
		if (!canReveal) return;
		revealed = true;
		drawing = false;
		previousPointer = null;
		await tick();
		resultElement?.focus({ preventScroll: true });
	}
</script>

<section class="draw-ending" aria-label="Draw the ending of a country's life-evaluation history">
	<div class="intro">
		<div><p class="eyebrow">A LITTLE PREDICTION GAME</p><h2>Finish the story.</h2><p class="dek">Draw where you think life evaluation went after {windowLabel(cutoff)}.</p></div>
		<div class="country-switch" role="group" aria-label="Choose a country; starts a new prediction">
			{#each choices as name}
				<button class:chosen={countryName === name} aria-pressed={countryName === name} disabled={!data.countries.some((c) => c.name === name || c.whrName === name)} onclick={() => selectCountry(name)}>{name}</button>
			{/each}
		</div>
	</div>

	{#if !country || !canDraw}
		<div class="unavailable" role="status">This country is missing the {windowLabel(cutoff)} starting value or all later observations. Choose another country to draw a prediction.</div>
	{:else}
		<div class="clue">
			<span class="clue-icon" aria-hidden="true">↗</span>
			<div><b>Your income clue</b>
				{#if incomeGrowth != null && incomeStart != null && incomeEnd != null}
					<p>GDP per person {incomeGrowth >= 0 ? 'grew' : 'fell'} <strong>{Math.abs(incomeGrowth).toFixed(0)}%</strong> between the 2018 and 2025 records: {money(incomeStart)} → {money(incomeEnd)} <span>(PPP).</span></p>
				{:else}<p>Income is unavailable for one of the two endpoints. You can still predict from the visible history.</p>{/if}
			</div>
		</div>

		<div class="chart-wrap" bind:clientWidth={width}>
			<!-- The drawing surface has an equivalent native range control for every prediction checkpoint below. -->
			<svg {width} {height} role="img" aria-label={`${country.name}: life evaluation from ${windowLabel(firstYear)} to ${windowLabel(lastYear)}. The last known value is ${baseline!.ladder.toFixed(2)} out of 10 in ${windowLabel(cutoff)}. The observed history is also available as a table after this chart. ${revealed ? 'Your prediction is coral; reported observations are teal.' : `Reported values after ${windowLabel(cutoff)} are hidden. Use the prediction sliders below as a keyboard alternative to drawing.`}`}
				class:can-draw={!revealed} class:drawing onpointerdown={pointerDown} onpointermove={pointerMove} onpointerup={pointerUp} onpointercancel={pointerUp}>
				<rect x={x(cutoff)} y={margin.top} width={plotRight - x(cutoff)} height={plotBottom - margin.top} rx="8" fill={revealed ? '#F5FAF8' : '#F5F2FF'} />
				<text class="axis-label" x={margin.left} y="17">Life evaluation · 0–10</text>
				<text class="zone-label" x={plotRight} y="17" text-anchor="end">{revealed ? 'THE REPORTED ENDING' : 'YOUR TURN'}</text>
				{#each [0, 2, 4, 6, 8, 10] as tick}
					<line class="gridline" x1={margin.left} x2={plotRight} y1={y(tick)} y2={y(tick)} />
					<text class="tick" x={margin.left - 12} y={y(tick)} dy=".35em" text-anchor="end">{tick}</text>
				{/each}
				<line class="divider" x1={x(cutoff)} x2={x(cutoff)} y1={margin.top} y2={plotBottom} />
				{#each xTicks as year}
					<text class="tick" x={x(year)} y={height - 17} text-anchor="middle">{windowLabel(year)}</text>
				{/each}
				<path class="actual-line" d={historyPath} />
				{#each allYears.filter((year) => year <= cutoff) as year}
					{@const point = records.get(year)}
					{#if validPoint(point)}<circle class="actual-dot" cx={x(year)} cy={y(point.ladder)} r={year === cutoff ? 4.5 : 2.7}><title>{windowLabel(year)}: {point.ladder.toFixed(2)} points</title></circle>{/if}
				{/each}
				{#if setCount > 0}
					<path class="prediction-line" d={predictionPath} />
					{#each predictions as prediction}
						<circle class="prediction-dot" cx={x(prediction.year)} cy={y(prediction.value)} r={anchors[prediction.year] != null ? 4.1 : 2.4} fill={anchors[prediction.year] != null ? '#F07167' : '#FFF7F5'}><title>Your prediction, {windowLabel(prediction.year)}: {prediction.value.toFixed(2)} points</title></circle>
					{/each}
				{:else if !revealed}
					<text class="draw-prompt" x={(x(cutoff) + plotRight) / 2} y={y(6.6)} text-anchor="middle">{width < 530 ? 'Draw here ↗' : 'What happens next? Draw here ↗'}</text>
				{/if}
				{#if revealed}
					<path class="actual-line revealed-line" d={actualPath} />
					{#each observedFuture as point}
						<circle class="actual-dot" cx={x(point.y)} cy={y(point.ladder)} r="3.7"><title>Reported, {windowLabel(point.y)}: {point.ladder.toFixed(2)} points</title></circle>
					{/each}
				{/if}
			</svg>
		</div>
		<div class="screen-reader-only"><table>
			<caption>{country.name}: observed life evaluation on a 0–10 scale, {windowLabel(firstYear)} through {windowLabel(revealed ? lastYear : cutoff)}.{#if !revealed} Later observations remain hidden until Reveal.{/if}</caption>
			<thead><tr><th scope="col">Survey window</th><th scope="col">Reported life evaluation</th></tr></thead>
			<tbody>{#each allYears.filter((year) => revealed || year <= cutoff) as year}{@const point = records.get(year)}<tr><th scope="row">{windowLabel(year)}</th><td>{validPoint(point) ? point.ladder.toFixed(2) : 'No observation'}</td></tr>{/each}</tbody>
		</table></div>

		<div class="chart-key"><span><i class="key-actual"></i>Reported life evaluation</span><span><i class="key-guess"></i>Your prediction</span><span class="window-note">Three-year survey windows · gaps = no data</span></div>

		{#if revealed}
			<div class="result" role="region" aria-label="Your prediction compared with the reported ending" tabindex="-1" bind:this={resultElement}>
				<div class="result-numbers"><div><span>Your {windowLabel(lastYear)} guess</span><strong class="guess-value">{forecastEnd.toFixed(2)}</strong></div><div><span>Reported {windowLabel(lastYear)}</span><strong class="actual-value">{final ? final.ladder.toFixed(2) : 'No data'}</strong></div><div><span>Average absolute gap</span><strong>{meanError?.toFixed(2) ?? 'No data'}<small> points</small></strong></div></div>
				<p>{#if endpointGap != null}Your final guess was {Math.abs(endpointGap) < 0.005 ? 'within 0.01 points of the reported value' : `${Math.abs(endpointGap).toFixed(2)} points ${endpointGap > 0 ? 'above' : 'below'} the reported value`}. {/if}The average gap uses {observedFuture.length} available survey windows, from {windowLabel(cutoff + 1)} through {windowLabel(lastYear)}.</p>
			</div>
		{:else}
			<p class="drawing-hint" aria-live="polite">{setCount === 0 ? `Start from ${baseline!.ladder.toFixed(2)} in ${windowLabel(cutoff)}. Drag or tap the shaded half.` : `${setCount} of ${futureYears.length} checkpoints set.`} {setCount < 2 ? 'Set at least two to reveal the ending.' : 'Ready to see the reported path?'}</p>
			<p class="prediction-rule">Your points are connected; after your last point, your prediction stays level.</p>
		{/if}

		<div class="actions">
			<div>{#if !revealed}<button class="reveal" disabled={!canReveal} onclick={reveal}>Reveal the ending</button>{:else}<button class="reveal" onclick={() => reset(true)}>Try a different ending</button>{/if}<button class="reset" onclick={() => reset(true)} disabled={setCount === 0 && !revealed}>Reset</button></div>
			{#if revealed}<a class="explore" href={explorerLink}>Compare this path in Explorer</a>{/if}
		</div>

		<details class="keyboard">
			<summary bind:this={sliderSummary}>{revealed ? 'Review your checkpoint predictions' : 'Use sliders instead of drawing'}</summary>
			<p>Use Tab to reach a slider, then arrow keys to change it. Unmarked years connect your points; after your last point, your prediction stays level.</p>
			<div class="sliders">
				{#each predictions as prediction}
					<label><span>{windowLabel(prediction.year)} <b>{prediction.value.toFixed(1)}</b></span><input type="range" min="0" max="10" step="0.1" value={prediction.value} disabled={revealed} aria-label={`Your predicted life evaluation for ${windowLabel(prediction.year)}`} aria-valuetext={`${prediction.value.toFixed(1)} out of 10`} oninput={(event) => setGuess(prediction.year, +event.currentTarget.value)} /></label>
				{/each}
			</div>
		</details>
		<p class="source">World Happiness Report life-evaluation averages; World Bank GDP per person. Income growth compares matching 2018 and 2025 records. Predictions stay in this page.</p>
	{/if}
</section>

<style>
	.draw-ending { position: relative; color: #142A4B; padding: 0; font-family: Arial, Helvetica, sans-serif; min-width: 0; }
	.intro { display: flex; justify-content: space-between; align-items: center; gap: 18px; }
	.eyebrow { color: #61779B; margin: 0 0 5px; font-size: 11px; font-weight: 700; letter-spacing: 1.7px; }
	h2 { margin: 0; font-size: 33px; line-height: 1.12; letter-spacing: -1.2px; }
	.dek { margin: 7px 0 0; color: #64748B; font-size: 15px; line-height: 1.4; }
	button, input { font: inherit; }
	button { cursor: pointer; transition: background .15s, border-color .15s; }
	button:disabled { cursor: default; }
	button:focus-visible, summary:focus-visible, a:focus-visible, input:focus-visible, .result:focus-visible { outline: 3px solid #387BD1; outline-offset: 4px; }
	.country-switch { display: flex; gap: 4px; padding: 4px; background: #F2F5FB; border: 1px solid #E2E8F2; border-radius: 12px; flex-shrink: 0; }
	.country-switch button { padding: 9px 13px; border: 1px solid transparent; border-radius: 9px; color: #5E718E; background: transparent; font-size: 14px; font-weight: 700; white-space: nowrap; }
	.country-switch button.chosen { color: #0C807B; border-color: #CCE2E0; background: white; box-shadow: 0 2px 6px #183E5F09; }
	.country-switch button:disabled { opacity: .45; }
	.clue { display: flex; gap: 12px; align-items: center; margin: 17px 0 10px; padding: 12px 16px; background: linear-gradient(110deg,#F0F7FF,#F4F1FD); border-radius: 12px; border: 1px solid #E5E8F5; }
	.clue-icon { display: inline-grid; place-items: center; width: 33px; height: 33px; flex-shrink: 0; font-size: 24px; color: #567BCE; background: white; border-radius: 10px; }
	.clue b { font-size: 12px; letter-spacing: .25px; color: #62749C; }
	.clue p { margin: 3px 0 0; color: #3E5876; font-size: 14px; line-height: 1.4; }
	.clue strong { color: #215CA6; font-weight: 700; }
	.clue p span { color: #71819A; }
	.chart-wrap { width: 100%; min-width: 0; }
	svg { display: block; max-width: 100%; overflow: visible; user-select: none; }
	svg.can-draw { touch-action: none; }
	svg.drawing { cursor: crosshair; }
	.gridline { stroke: #E3E9F1; stroke-width: 1; }
	.divider { stroke: #C9C3E1; stroke-width: 1.3; stroke-dasharray: 4 5; }
	.axis-label { fill: #566D8A; font-size: 12px; font-weight: 700; }
	.zone-label { fill: #8277AB; font-size: 10px; font-weight: 700; letter-spacing: 1px; }
	.tick { fill: #728298; font-size: 12px; }
	.actual-line { stroke: #0D9B8A; fill: none; stroke-width: 3.2; stroke-linecap: round; stroke-linejoin: round; }
	.actual-dot { fill: #0D9B8A; stroke: white; stroke-width: 1.6; }
	.prediction-line { stroke: #F07167; fill: none; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; stroke-dasharray: 7 5; }
	.prediction-dot { stroke: #F07167; stroke-width: 1.4; }
	.revealed-line { animation: appear .45s ease-out; }
	.draw-prompt { fill: #A08DBF; font-size: 15px; font-weight: 700; pointer-events: none; }
	.chart-key { display: flex; gap: 10px 18px; align-items: center; flex-wrap: wrap; margin-top: -3px; color: #536B87; font-size: 12px; line-height: 1.5; }
	.chart-key span { display: inline-flex; gap: 7px; align-items: center; }
	.chart-key i { display: inline-block; width: 21px; border-top: 3px solid; }
	.key-actual { border-color: #0D9B8A !important; }
	.key-guess { border-color: #F07167 !important; border-top-style: dashed !important; }
	.chart-key .window-note { margin-left: auto; color: #8996A9; font-size: 11px; }
	.drawing-hint { color: #687991; margin: 14px 0 3px; font-size: 13px; line-height: 1.5; min-height: 20px; }
	.prediction-rule { color: #8290A4; font-size: 11px; line-height: 1.5; margin: 0 0 11px; }
	.actions, .actions > div { display: flex; align-items: center; gap: 11px; }
	.actions { justify-content: space-between; flex-wrap: wrap; }
	.reveal { border: 1px solid #0B827B; border-radius: 10px; padding: 11px 17px; background: #0D8D83; color: white; font-size: 14px; font-weight: 700; box-shadow: 0 3px 8px #0D8D831A; }
	.reveal:hover:enabled { background: #08776F; }
	.reveal:disabled { background: #CEDAD9; border-color: #CEDAD9; color: #F8FBFB; box-shadow: none; }
	.reset { background: transparent; border: 0; padding: 9px; color: #73849D; font-size: 13px; }
	.reset:disabled { opacity: .4; }
	.explore { color: #3572AE; font-size: 13px; text-decoration: none; font-weight: 700; }
	.explore:hover { text-decoration: underline; }
	.result { background: #F6FAFC; border: 1px solid #E4ECF2; border-radius: 12px; padding: 12px 15px; margin: 12px 0; }
	.result-numbers { display: grid; grid-template-columns: 1fr 1fr 1.2fr; gap: 12px; }
	.result-numbers > div { display: flex; flex-direction: column; gap: 3px; }
	.result-numbers span { font-size: 11px; color: #73849A; }
	.result-numbers strong { font-size: 25px; font-variant-numeric: tabular-nums; letter-spacing: -.6px; }
	.result-numbers small { margin-left: 4px; font-size: 12px; color: #667C95; font-weight: 400; letter-spacing: 0; }
	.result-numbers .guess-value { color: #D9645B; }
	.result-numbers .actual-value { color: #0D8D83; }
	.result p { margin: 7px 0 0; color: #6A7B91; font-size: 12px; line-height: 1.5; }
	.keyboard { margin-top: 13px; padding-top: 11px; border-top: 1px solid #E9EDF4; color: #5C718E; }
	summary { cursor: pointer; font-size: 13px; }
	.keyboard p { font-size: 12px; line-height: 1.5; color: #7C8BA1; margin: 9px 0; }
	.sliders { display: grid; grid-template-columns: repeat(4, minmax(0,1fr)); gap: 10px 23px; }
	.sliders label { display: flex; flex-direction: column; gap: 5px; }
	.sliders label span { display: flex; justify-content: space-between; gap: 6px; font-size: 12px; }
	.sliders b { color: #D9645B; font-variant-numeric: tabular-nums; }
	.sliders input { width: 100%; margin: 4px 0; accent-color: #E9766B; }
	.source { margin: 11px 0 0; color: #8A97AA; font-size: 10px; line-height: 1.5; }
	.unavailable { margin-top: 20px; padding: 20px; background: #F5F7FC; border-radius: 12px; color: #63738D; line-height: 1.6; }
	.screen-reader-only { position: absolute; left: 0; top: 0; width: 1px; height: 1px; padding: 0; margin: 0; overflow: hidden; clip: rect(0,0,0,0); clip-path: inset(50%); white-space: nowrap; border: 0; }
	@keyframes appear { from { opacity: 0; } to { opacity: 1; } }
	@media (max-width: 850px) { .intro { align-items: flex-start; flex-direction: column; gap: 14px; } .country-switch button { padding: 8px 14px; } .chart-key .window-note { margin-left: 0; } }
	@media (max-width: 520px) { h2 { font-size: 29px; } .dek { font-size: 14px; } .clue { padding: 11px; align-items: flex-start; } .clue p { font-size: 13px; } .clue-icon { display: none; } .country-switch { width: 100%; box-sizing: border-box; } .country-switch button { flex: 1; padding: 8px; font-size: 13px; } .draw-prompt { font-size: 13px; } .sliders { grid-template-columns: repeat(2, minmax(0,1fr)); } .result-numbers { gap: 9px; } .result-numbers span { font-size: 10px; } .result-numbers strong { font-size: 23px; } .result-numbers small { display: block; } .actions { gap: 14px; } .chart-key { font-size: 11px; gap: 6px 13px; } }
	@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important; } }
</style>
