<script lang="ts">
	import * as d3 from 'd3';
	import type { GeoPermissibleObjects } from 'd3';
	import { resolve } from '$app/paths';
	import type { Country, ExplorerData, Point, World } from '../explorer/types';
	import { money, signed, windowLabel } from '../explorer/util';

	let { data, world }: { data: ExplorerData; world?: World } = $props();
	type Pair = [Country, Country];
	type Mode = 'levels' | 'change';
	type Spec = { names: [string, string]; theme: string; mode: Mode };
	type Facts = { headline: string[]; figure: string; caption: string; note: string };
	const INK = ['#117E80', '#D46B4E'];
	const specs: Spec[] = [
		{ names: ['Costa Rica', 'United States'], theme: 'The income shortcut', mode: 'levels' },
		{ names: ['China', 'India'], theme: 'Two directions', mode: 'change' },
		{ names: ['Finland', 'Singapore'], theme: 'Beyond the income ranking', mode: 'levels' },
		{ names: ['Brazil', 'Japan'], theme: 'A different order', mode: 'levels' },
		{ names: ['Portugal', 'Germany'], theme: 'Similar growth, different gains', mode: 'change' },
		{ names: ['Lithuania', 'Japan'], theme: 'Almost the same GDP', mode: 'levels' }
	];
	let index = $state(0);
	let seen = $state<number[]>([0]);
	let stamps = $state<number[]>([]);
	let plotWidth = $state(520);
	let announcement = $state('');
	let years = $derived([...data.years].sort((a, b) => a - b));
	let startYear = $derived(years[0]);
	let endYear = $derived(years.at(-1)!);
	const valid = (p: Point | undefined): p is Point & { gdp: number } =>
		!!p && p.gdp !== null && Number.isFinite(p.gdp) && p.gdp > 0 && Number.isFinite(p.ladder);
	const at = (c: Country, y: number) => c.series.find((p) => p.y === y);
	const change = (c: Country, channel: 'gdp' | 'ladder') => {
		const a = at(c, startYear)!;
		const b = at(c, endYear)!;
		return channel === 'gdp' ? (b.gdp! / a.gdp! - 1) * 100 : b.ladder - a.ladder;
	};
	let cards = $derived(specs.map((spec) => {
		const countries = spec.names.map((name) => data.countries.find((c) => c.whrName === name));
		const available = years.length > 1 && countries.every((c) => c && valid(at(c, startYear)) && valid(at(c, endYear)));
		return { ...spec, available, countries: available ? countries as Pair : null };
	}));
	let card = $derived(cards[index]);
	let pair = $derived(card.countries);
	let availableIndices = $derived(cards.flatMap((c, i) => c.available ? [i] : []));
	let facts = $derived.by((): Facts | null => {
		if (!pair) return null;
		const [a, b] = pair;
		const pa = at(a, endYear)!;
		const pb = at(b, endYear)!;
		const difference = pa.ladder - pb.ladder;
		switch (index) {
			case 0: return {
				headline: ['Less GDP per person.', 'A higher happiness score.'],
				figure: `${Math.round(pa.gdp! / pb.gdp! * 100)}%`, caption: `of ${b.name} GDP per capita`,
				note: `${a.name} records ${pa.ladder.toFixed(2)} life-evaluation points, versus ${pb.ladder.toFixed(2)} in ${b.name} — a ${difference.toFixed(2)}-point difference. The GDP ranking goes the other way.`
			};
			case 1: return {
				headline: ['GDP rose in both.', 'Happiness moved apart.'],
				figure: `${signed(change(a, 'ladder'))} / ${signed(change(b, 'ladder'))}`, caption: `${a.name} / ${b.name} · change in points`,
				note: `GDP per capita grew ${signed(change(a, 'gdp'), 0)}% in ${a.name} and ${signed(change(b, 'gdp'), 0)}% in ${b.name}. Their life-evaluation changes have opposite signs.`
			};
			case 2: return {
				headline: ['More GDP does not fix', 'the happiness ranking.'],
				figure: `${(pb.gdp! / pa.gdp!).toFixed(1)}×`, caption: `${b.name} GDP per capita / ${a.name}`,
				note: `${b.name} has ${money(pb.gdp!)} GDP per capita, compared with ${money(pa.gdp!)} in ${a.name}. Yet ${a.name} records ${difference.toFixed(2)} more life-evaluation points.`
			};
			case 3: return {
				headline: ['Brazil’s score is higher.', 'Japan’s GDP is higher.'],
				figure: difference.toFixed(2), caption: 'point difference in life evaluation',
				note: `${a.name}: ${pa.ladder.toFixed(2)} points and ${money(pa.gdp!)} GDP per capita. ${b.name}: ${pb.ladder.toFixed(2)} points and ${money(pb.gdp!)}. Two measures, two different rankings.`
			};
			case 4: return {
				headline: ['Similar GDP growth.', 'Different happiness gains.'],
				figure: `${signed(change(a, 'gdp'), 0)}% / ${signed(change(b, 'gdp'), 0)}%`, caption: `${a.name} / ${b.name} · GDP growth`,
				note: `Life evaluation increased by ${signed(change(a, 'ladder'))} points in ${a.name} and ${signed(change(b, 'ladder'))} in ${b.name}, alongside similar percentage growth in GDP per capita.`
			};
			default: return {
				headline: ['Nearly the same GDP.', 'Different happiness scores.'],
				figure: `${(Math.abs(pa.gdp! / pb.gdp! - 1) * 100).toFixed(2)}%`, caption: `GDP-per-capita difference, relative to ${b.name}`,
				note: `${a.name} and ${b.name} record ${money(pa.gdp!)} and ${money(pb.gdp!)} GDP per capita. Their life-evaluation scores differ by ${difference.toFixed(2)} points (${pa.ladder.toFixed(2)} versus ${pb.ladder.toFixed(2)}).`
			};
		}
	});
	function openCard(next: number) {
		index = next;
		if (!seen.includes(next)) seen = [...seen, next];
		announcement = `Postcard ${next + 1} of ${cards.length}: ${cards[next].names.join(' and ')}.`;
	}
	function nextCard(random: boolean) {
		const unseen = availableIndices.filter((i) => !seen.includes(i) && i !== index);
		const pool = unseen.length ? unseen : availableIndices.filter((i) => i !== index);
		if (!pool.length) return;
		const next = random ? pool[Math.floor(Math.random() * pool.length)] : pool.find((i) => i > index) ?? pool[0];
		openCard(next);
	}
	function stamp() {
		if (!card.available || stamps.includes(index)) return;
		stamps = [...stamps, index];
		announcement = `Postcard stamped. ${stamps.length} of ${cards.length} collected.`;
	}
	function reset() {
		index = 0;
		seen = [0];
		stamps = [];
		announcement = 'Collection reset. Postcard 1 is open; no stamps collected.';
	}
	let comparisonUrl = $derived(`${resolve('/explorer')}?${new URLSearchParams({
		view: 'trajectories', compare: card.names.join('|'), country: card.names[0],
		year: String(endYear), basis: card.mode === 'change' ? 'change' : 'levels', spin: '0'
	})}`);
	function outline(country: Country): string | null {
		const feature = world?.features.find((f) => f.properties.code === country.geo);
		if (!feature || feature.properties.small || feature.geometry.type === 'Point') return null;
		let geometry = feature.geometry as unknown as GeoPermissibleObjects;
		if (feature.geometry.type === 'MultiPolygon') {
			const parts = (feature.geometry.coordinates as number[][][][]).map((coordinates) => ({ type: 'Polygon', coordinates }) as GeoPermissibleObjects);
			geometry = parts.sort((a, b) => d3.geoArea(b) - d3.geoArea(a))[0];
		}
		const projection = d3.geoNaturalEarth1().fitExtent([[5, 3], [75, 57]], geometry);
		return d3.geoPath(projection)(geometry);
	}
	let series = $derived(pair?.map((c) => ({ country: c, points: years.map((year) => {
		const p = at(c, year);
		return valid(p) ? p : null;
	}) })) ?? []);
	let left = 43;
	let right = 108;
	let plotInnerWidth = $derived(Math.max(100, plotWidth - left - right));
	let x = $derived(d3.scaleLinear().domain([startYear, endYear]).range([0, plotInnerWidth]));
	const chartRows = [
		{ channel: 'gdp' as const, top: 27, title: 'GDP per capita' },
		{ channel: 'ladder' as const, top: 178, title: 'Life evaluation' }
	];
	const plotHeight = 94;
	function value(p: Point, c: Country, channel: 'gdp' | 'ladder') {
		if (card.mode === 'levels') return channel === 'gdp' ? p.gdp! : p.ladder;
		const baseline = at(c, startYear)!;
		return channel === 'gdp' ? (p.gdp! / baseline.gdp! - 1) * 100 : p.ladder - baseline.ladder;
	}
	function yScale(channel: 'gdp' | 'ladder') {
		const values = series.flatMap(({ country, points }) => points.flatMap((p) => p ? [value(p, country, channel)] : []));
		const extent = d3.extent(values) as [number | undefined, number | undefined];
		const lo = card.mode === 'levels' ? 0 : Math.min(0, extent[0] ?? 0);
		const hi = card.mode === 'levels' && channel === 'ladder' ? 10 : Math.max(0.1, extent[1] ?? 1);
		return d3.scaleLinear().domain([lo, hi]).nice(3).range([plotHeight, 0]);
	}
	function lineFor(c: Country, points: (Point | null)[], channel: 'gdp' | 'ladder') {
		const y = yScale(channel);
		return d3.line<Point | null>().defined((p) => p !== null).x((p) => x(p!.y)).y((p) => y(value(p!, c, channel)))(points);
	}
	function chartValue(v: number, channel: 'gdp' | 'ladder', exact = false) {
		if (card.mode === 'change') return channel === 'gdp' ? `${signed(v, exact ? 1 : 0)}%` : signed(v, exact ? 2 : 1);
		return channel === 'gdp' ? money(v) : v.toFixed(exact ? 2 : 0);
	}
	function endpointLabels(channel: 'gdp' | 'ladder') {
		const y = yScale(channel);
		const labels = series.map(({ country }, i) => ({ country, i, v: value(at(country, endYear)!, country, channel), labelY: y(value(at(country, endYear)!, country, channel)) }));
		labels.sort((a, b) => a.labelY - b.labelY);
		for (let i = 0; i < labels.length; i++) labels[i].labelY = Math.max(6, labels[i].labelY, i ? labels[i - 1].labelY + 29 : 0);
		for (let i = labels.length - 1; i >= 0; i--) labels[i].labelY = Math.min(plotHeight - 8, labels[i].labelY, i < labels.length - 1 ? labels[i + 1].labelY - 29 : plotHeight);
		return labels;
	}
	let xTicks = $derived(plotWidth < 390 ? [startYear, endYear] : [startYear, years[Math.floor(years.length / 2)], endYear]);
</script>

<section class="surprise-deck" aria-label="Six data postcards">
	<div class="deck-toolbar">
		<p><span class="tiny-star" aria-hidden="true">✳</span> A small discovery, addressed to you.</p>
		<div class="deck-actions">
			<button class="shuffle" onclick={() => nextCard(true)} disabled={!availableIndices.some((i) => i !== index)}><span aria-hidden="true">⤨</span> Shuffle</button>
			<button class="next" onclick={() => nextCard(false)} disabled={!availableIndices.some((i) => i !== index)}>Next discovery</button>
		</div>
	</div>
	<div class="postcard" class:collected={stamps.includes(index)}>
		<div class="airmail" aria-hidden="true"></div>
		<header class="postal-header">
			<div class="postmark"><span>DIRECT LABELS</span><strong>FIELD NOTES</strong><span>No. {String(index + 1).padStart(2, '0')} / {String(cards.length).padStart(2, '0')}</span></div>
			<div class="postal-address"><span>A WORLD HAPPINESS POSTCARD</span><p>{card.mode === 'change' ? `${windowLabel(startYear)} → ${windowLabel(endYear)}` : windowLabel(endYear)}<small>{card.mode === 'change' ? 'Change between survey windows' : 'Latest survey window'}</small></p></div>
			<div class="postal-stamp" class:stamped={stamps.includes(index)} aria-label={stamps.includes(index) ? 'This postcard is stamped' : 'Unstamped postcard'}><span aria-hidden="true">{stamps.includes(index) ? '✓' : '✳'}</span><small>{stamps.includes(index) ? 'COLLECTED' : 'DISCOVER'}</small></div>
		</header>
		{#key index}
			<div class="card-body">
				<div class="story-copy">
					<p class="eyebrow">{card.theme}</p>
					{#if facts && pair}
						<h3>{facts.headline[0]}<br /><em>{facts.headline[1]}</em></h3>
						<div class="fact-figure" class:long={facts.figure.length > 8}>{facts.figure}</div>
						<p class="figure-caption">{facts.caption}</p>
						<p class="discovery-note">{facts.note}</p>
						<p class="reading-prompt">One comparison opens a question. It does not explain its cause.</p>
						<a class="comparison-link" href={comparisonUrl}>Open this comparison</a>
					{:else}
						<h3>This postcard needs<br /><em>a little more data.</em></h3>
						<p class="discovery-note">This comparison needs GDP and life-evaluation observations for both {card.names.join(' and ')} in {startYear} and {endYear}. At least one observation is unavailable.</p>
						<p class="reading-prompt">Try another discovery. Missing values are never replaced with zero.</p>
					{/if}
				</div>
				<div class="postcard-graphic">
					<div class="country-pair">
						{#each card.names as name, i (name)}
							{@const country = data.countries.find((c) => c.whrName === name)}
							{@const shape = country ? outline(country) : null}
							<div class="country-heading" style={`--country-color:${INK[i]}`}>
								<div class="country-mark" aria-hidden="true">
									{#if shape}<svg viewBox="0 0 80 60"><path d={shape} /></svg>{:else}<span>{country?.iso3 ?? name.slice(0, 3).toUpperCase()}</span>{/if}
								</div>
								<div><span class="country-number">{i === 0 ? '01' : '02'}</span><h4>{country?.name ?? name}</h4><small>{country?.region ?? 'No country data'}</small></div>
							</div>
						{/each}
					</div>
					{#if pair}
						<div class="charts" bind:clientWidth={plotWidth}>
							<svg width={plotWidth} height="312" role="img" aria-label={`${card.names.join(' and ')}: GDP per capita and life evaluation over survey windows ending ${startYear} to ${endYear}${card.mode === 'change' ? ', shown as changes from the first window' : ''}`}>
								{#each chartRows as row (row.channel)}
									{@const y = yScale(row.channel)}
									<g transform={`translate(${left},${row.top})`}>
										<text class="chart-title" x="0" y="-12">{row.title}<tspan> · {card.mode === 'change' ? (row.channel === 'gdp' ? '% change' : 'point change') : row.channel === 'gdp' ? 'PPP dollars' : '0–10'}</tspan></text>
										{#each y.ticks(3) as tick (tick)}
											<line class="chart-grid" class:zero={tick === 0} x1="0" x2={plotInnerWidth} y1={y(tick)} y2={y(tick)} />
											<text class="chart-tick" x="-8" y={y(tick)} dy="0.32em" text-anchor="end">{chartValue(tick, row.channel)}</text>
										{/each}
										{#each xTicks as year (year)}<text class="chart-tick" x={x(year)} y={plotHeight + 16} text-anchor="middle">{year}</text>{/each}
										{#each series as { country, points }, i (country.whrName)}
											<path class="data-line" d={lineFor(country, points, row.channel)} stroke={INK[i]} />
											{#each points as p, j (years[j])}{#if p}<circle cx={x(p.y)} cy={y(value(p, country, row.channel))} r={p.y === endYear ? 3.5 : 1.6} fill={INK[i]} />{/if}{/each}
										{/each}
										{#each endpointLabels(row.channel) as label (label.country.whrName)}
											<path class="label-rule" d={`M${plotInnerWidth + 4},${y(label.v)} L${plotInnerWidth + 12},${label.labelY} H${plotInnerWidth + 17}`} stroke={INK[label.i]} />
											<text class="end-name" x={plotInnerWidth + 22} y={label.labelY - 2} fill={INK[label.i]}>{label.country.name}</text>
											<text class="end-number" x={plotInnerWidth + 22} y={label.labelY + 11}>{chartValue(label.v, row.channel, true)}</text>
										{/each}
									</g>
								{/each}
								<text class="time-label" x={left + plotInnerWidth / 2} y="309" text-anchor="middle">Survey window ending</text>
							</svg>
						</div>
						<p class="chart-note">{card.mode === 'change' ? `Both paths start at zero in ${windowLabel(startYear)}. ` : ''}The same years, two measures. Lines join available observations.</p>
					{:else}<div class="unavailable-chart">No complete comparison to plot.</div>{/if}
				</div>
			</div>
		{/key}
		<footer class="postcard-footer">
			<div><span class="footer-label">A NOTE ON THE NUMBERS</span><p>GDP per capita is an economic average, not a person’s income. Happiness means average life evaluation.</p></div>
			<button class="collect-button" class:done={stamps.includes(index)} disabled={!card.available || stamps.includes(index)} onclick={stamp}>{stamps.includes(index) ? '✓ Postcard stamped' : '＋ Stamp this postcard'}</button>
		</footer>
	</div>
	<div class="collection-bar">
		<div class="collection-caption"><strong>{stamps.length} / {cards.length}</strong><span>stamps collected<small>{seen.length} of {cards.length} discoveries opened · this visit only</small></span></div>
		<div class="card-pagination" role="group" aria-label="Choose a data postcard">
			{#each cards as c, i (i)}<button class:current={index === i} class:has-stamp={stamps.includes(i)} aria-current={index === i ? 'true' : undefined} aria-label={`Open postcard ${i + 1}: ${c.names.join(' and ')}${stamps.includes(i) ? ', stamped' : ''}${!c.available ? ', data unavailable' : ''}`} onclick={() => openCard(i)}>{stamps.includes(i) ? '✓' : String(i + 1).padStart(2, '0')}</button>{/each}
		</div>
		<button class="reset" onclick={reset} disabled={stamps.length === 0 && seen.length === 1 && index === 0}>Reset collection</button>
	</div>
	<details class="sources">
		<summary>Source, periods & exact values</summary>
		<p>{data.source}. Each year labels the end of a three-year survey window: {startYear} means {windowLabel(startYear)}, and {endYear} means {windowLabel(endYear)}. Changes compare those windows. Country outlines show the largest landmass at separate scales; a code replaces an unavailable outline.</p>
		<p>These are six editorially selected examples, not a representative sample or a causal test. Lines break when a country’s paired observations are missing; connections between available windows are not annual estimates.</p>
		{#if pair}<div class="values-scroll"><table><caption>Exact endpoint values for this postcard</caption><thead><tr><th scope="col">Country</th><th scope="col">Survey window</th><th scope="col">GDP per capita (PPP)</th><th scope="col">Life evaluation</th></tr></thead><tbody>{#each pair as country (country.whrName)}{#each [startYear, endYear] as year (year)}{@const p = at(country, year)!}<tr><th scope="row">{country.name}</th><td>{windowLabel(year)}</td><td>${p.gdp!.toLocaleString('en-US', { maximumFractionDigits: 0 })}</td><td>{p.ladder.toFixed(3)}</td></tr>{/each}{/each}</tbody></table></div>{/if}
	</details>
	<p class="sr-only" role="status" aria-live="polite">{announcement}</p>
</section>

<style>
	.surprise-deck { --navy: #193847; --teal: #117e80; --coral: #d46b4e; color: var(--navy); width: 100%; min-width: 0; }
	button, a { -webkit-tap-highlight-color: transparent; }
	button { font: inherit; cursor: pointer; }
	button:disabled { cursor: default; }
	button:focus-visible, a:focus-visible, summary:focus-visible { outline: 3px solid var(--teal); outline-offset: 4px; }
	.deck-toolbar { display: flex; justify-content: space-between; align-items: center; gap: 18px; margin-bottom: 16px; }
	.deck-toolbar p { display: flex; align-items: center; gap: 9px; margin: 0; font-size: 13px; color: #6a7f84; }
	.tiny-star { color: var(--coral); font-size: 23px; }
	.deck-actions { display: flex; gap: 9px; }
	.deck-actions button { border: 1px solid #cfdcdb; padding: 10px 15px; border-radius: 6px; font-size: 12px; font-weight: 650; }
	.shuffle { background: transparent; color: var(--navy); }
	.shuffle span { display: inline-block; margin-right: 6px; font-size: 17px; line-height: 0; }
	.deck-actions .next { background: var(--navy); border-color: var(--navy); color: #fff; }
	.deck-actions button:hover:not(:disabled) { transform: translateY(-1px); box-shadow: 0 3px 6px #19384712; }
	.deck-actions button:disabled { opacity: 0.45; }
	.postcard { position: relative; background: #fffef9; border: 1px solid #d2dcd8; box-shadow: 0 8px 25px #19384708, 0 2px 3px #19384703; border-radius: 3px; overflow: hidden; }
	.airmail { height: 5px; background: repeating-linear-gradient(120deg, #193847 0 16px, #fffef9 16px 28px, #d46b4e 28px 44px, #fffef9 44px 56px); opacity: 0.75; }
	.postal-header { display: flex; align-items: center; gap: 24px; padding: 24px 30px 19px; border-bottom: 1px solid #e8ebe2; }
	.postmark { display: flex; flex-direction: column; gap: 3px; padding-right: 23px; border-right: 1px solid #d5ded7; flex: 0 0 auto; }
	.postmark span { font: 9px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace; letter-spacing: 1.3px; color: #7d8d8e; }
	.postmark strong { font: 650 15px/1.2 ui-monospace, SFMono-Regular, Menlo, monospace; letter-spacing: 1.3px; }
	.postal-address > span { font: 9px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace; letter-spacing: 1.4px; color: #7d8d8e; }
	.postal-address p { margin: 5px 0 0; font-weight: 650; font-size: 16px; }
	.postal-address small { display: inline-block; font-size: 10px; font-weight: 400; color: #899796; margin-left: 10px; }
	.postal-stamp { width: 57px; height: 63px; margin-left: auto; flex: 0 0 57px; border: 1px dashed #8ca8a2; outline: 3px solid #f1f5ed; outline-offset: -5px; background: #f1f5ed; display: flex; flex-direction: column; align-items: center; justify-content: center; color: #768d82; transform: rotate(5deg); }
	.postal-stamp > span { font-size: 25px; line-height: 1.2; }
	.postal-stamp small { font: 6px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; letter-spacing: 1px; }
	.postal-stamp.stamped { color: var(--teal); background: #e5f0e9; border-color: var(--teal); }
	.card-body { display: grid; grid-template-columns: minmax(0, .78fr) minmax(0, 1.22fr); padding: 28px 30px 22px; gap: 30px; animation: reveal 220ms ease-out; }
	.story-copy { min-width: 0; padding: 4px 0 0; display: flex; flex-direction: column; align-items: flex-start; }
	.eyebrow { font: 9px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; text-transform: uppercase; letter-spacing: 1.6px; color: var(--coral); margin: 0 0 12px; }
	h3 { font-family: Georgia, 'Times New Roman', serif; font-weight: 400; font-size: clamp(25px, 2.2vw, 35px); letter-spacing: -.8px; line-height: 1.17; margin: 0; }
	h3 em { color: var(--teal); font-style: normal; }
	.fact-figure { font-family: Georgia, 'Times New Roman', serif; font-size: clamp(53px, 5.6vw, 76px); letter-spacing: -3px; line-height: 1.04; margin: 25px 0 6px; color: var(--navy); font-variant-numeric: lining-nums tabular-nums; }
	.fact-figure.long { font-size: clamp(28px, 3.3vw, 45px); letter-spacing: -1.3px; margin-top: 30px; }
	.figure-caption { margin: 0; color: #7c8985; font-size: 10px; line-height: 1.5; }
	.discovery-note { margin: 20px 0 0; font-size: 13px; line-height: 1.65; color: #506c73; max-width: 370px; }
	.reading-prompt { font-size: 10px; line-height: 1.6; color: #8b9691; max-width: 310px; margin: 12px 0 18px; }
	.comparison-link { color: var(--teal); text-decoration: none; font-size: 12px; font-weight: 650; padding: 8px 0 5px; border-bottom: 1px solid #a7c3b9; margin-top: auto; }
	.comparison-link:hover { color: var(--navy); border-color: var(--navy); }
	.postcard-graphic { min-width: 0; border-left: 1px dashed #d8dfd6; padding-left: 27px; }
	.country-pair { display: grid; grid-template-columns: 1fr 1fr; gap: 15px; padding: 0 0 15px; border-bottom: 1px solid #edf0e7; margin-bottom: 17px; }
	.country-heading { display: flex; align-items: center; gap: 9px; min-width: 0; }
	.country-mark { width: 61px; height: 48px; flex: 0 0 61px; display: flex; align-items: center; justify-content: center; color: var(--country-color); background: color-mix(in srgb, var(--country-color) 5%, transparent); border-radius: 2px; }
	.country-mark svg { width: 61px; height: 46px; fill: var(--country-color); opacity: .8; }
	.country-mark > span { font: 600 15px/1 ui-monospace, SFMono-Regular, Menlo, monospace; letter-spacing: 1px; opacity: .8; }
	.country-number { font: 8px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; color: var(--country-color); }
	h4 { margin: 2px 0 3px; font-size: 13px; line-height: 1.1; color: var(--country-color); font-weight: 650; }
	.country-heading small { display: block; font-size: 8px; color: #909e98; }
	.charts { width: 100%; min-width: 0; }
	.charts svg { display: block; overflow: visible; width: 100%; font-family: inherit; }
	.chart-title { fill: #43636c; font-size: 11px; font-weight: 650; }
	.chart-title tspan { fill: #93a098; font-size: 9px; font-weight: 400; }
	.chart-grid { stroke: #e9ede5; stroke-width: 1; }
	.chart-grid.zero { stroke: #cdd8cf; }
	.chart-tick { fill: #92a197; font-size: 9px; font-variant-numeric: tabular-nums; }
	.data-line { fill: none; stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
	.label-rule { fill: none; stroke-width: .75; opacity: .65; }
	.end-name { font-size: 9.5px; font-weight: 600; }
	.end-number { fill: #738b87; font-size: 9px; font-variant-numeric: tabular-nums; }
	.time-label { fill: #9aa69d; font-size: 9px; }
	.chart-note { margin: 7px 0 0; text-align: center; font-size: 9px; line-height: 1.5; color: #96a096; }
	.unavailable-chart { min-height: 270px; display: grid; place-items: center; color: #89938e; font-size: 12px; }
	.postcard-footer { display: flex; align-items: center; justify-content: space-between; gap: 25px; border-top: 1px solid #e7ebe2; padding: 16px 30px; background: #f8f9f1; }
	.footer-label { color: #92a092; font: 8px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; letter-spacing: 1.1px; }
	.postcard-footer p { color: #83938a; font-size: 9px; line-height: 1.5; margin: 3px 0 0; }
	.collect-button { border: 1px dashed #b2c4b6; background: transparent; padding: 10px 13px; border-radius: 3px; color: var(--teal); font-size: 11px; font-weight: 600; white-space: nowrap; }
	.collect-button:hover:not(:disabled) { background: #eaf3eb; border-color: var(--teal); }
	.collect-button.done { border-style: solid; background: #eaf2e8; }
	.collect-button:disabled:not(.done) { color: #a7b2a8; }
	.collection-bar { display: flex; align-items: center; gap: 20px; margin: 21px 0 0; }
	.collection-caption { display: flex; align-items: center; gap: 10px; }
	.collection-caption strong { font: 400 25px/1 Georgia, 'Times New Roman', serif; white-space: nowrap; }
	.collection-caption > span { font-size: 10px; color: #5f7c7e; }
	.collection-caption small { display: block; color: #93a09e; font-size: 9px; margin-top: 4px; }
	.card-pagination { display: flex; gap: 7px; margin-left: auto; }
	.card-pagination button { width: 31px; height: 36px; border: 1px solid #d6dfd8; background: #fffef9; border-radius: 2px; color: #94a19c; font: 10px/1 ui-monospace, SFMono-Regular, Menlo, monospace; }
	.card-pagination button.current { color: var(--teal); border-color: var(--teal); box-shadow: 0 2px 0 var(--teal); }
	.card-pagination button.has-stamp { background: #e8f1e8; color: var(--teal); }
	.reset { font-size: 10px; padding: 7px 0; color: #8a9b98; background: transparent; border: 0; text-decoration: underline; text-underline-offset: 3px; }
	.reset:disabled { opacity: .45; }
	.sources { margin: 23px 0 0; color: #7e9492; font-size: 10px; }
	.sources summary { cursor: pointer; width: fit-content; }
	.sources p { line-height: 1.6; max-width: 900px; }
	.values-scroll { overflow-x: auto; }
	table { border-collapse: collapse; text-align: left; min-width: 490px; font-size: 10px; color: #647f7e; }
	caption { text-align: left; padding: 5px 8px; font-weight: 650; }
	th, td { border-bottom: 1px solid #dfe7df; padding: 8px; }
	th { font-weight: 600; }
	.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
	@keyframes reveal { from { opacity: .55; transform: translateY(4px); } to { opacity: 1; transform: translateY(0); } }
	@media (max-width: 1000px) {
		.card-body { grid-template-columns: minmax(0, .85fr) minmax(0, 1.15fr); padding: 23px; gap: 22px; }
		.postcard-graphic { padding-left: 19px; }
		.country-heading { gap: 6px; }
		.country-mark { width: 42px; flex-basis: 42px; }
		.country-mark svg { width: 42px; }
		h4 { font-size: 11px; }
		.postal-header { padding: 20px 23px 17px; }
		.postcard-footer { padding: 14px 23px; }
	}
	@media (max-width: 760px) {
		.deck-toolbar { align-items: flex-start; }
		.deck-toolbar p { max-width: 170px; line-height: 1.4; font-size: 11px; }
		.deck-actions button { padding: 9px 11px; font-size: 11px; }
		.card-body { grid-template-columns: 1fr; gap: 25px; }
		.story-copy { padding-top: 0; }
		h3 { font-size: 31px; }
		.fact-figure { font-size: 64px; margin-top: 19px; }
		.fact-figure.long { font-size: 40px; margin-top: 21px; }
		.discovery-note { max-width: none; margin-top: 15px; }
		.reading-prompt { max-width: none; margin-bottom: 8px; }
		.postcard-graphic { padding: 22px 0 0; border-left: 0; border-top: 1px dashed #d8dfd6; }
		.country-mark { width: 61px; flex-basis: 61px; }
		.country-mark svg { width: 61px; }
		h4 { font-size: 13px; }
		.postal-address small { display: block; margin: 3px 0 0; }
		.collection-bar { flex-wrap: wrap; gap: 17px; }
		.card-pagination { margin-left: auto; }
		.reset { margin-left: auto; }
	}
	@media (max-width: 480px) {
		.deck-toolbar { flex-wrap: wrap; gap: 11px; }
		.deck-toolbar p { max-width: none; }
		.deck-actions { width: 100%; }
		.deck-actions .next { margin-left: auto; }
		.postal-header { padding: 17px 17px 15px; gap: 12px; }
		.postmark { padding-right: 10px; }
		.postmark strong { font-size: 11px; }
		.postmark span { font-size: 7px; letter-spacing: .8px; }
		.postal-address > span { font-size: 7px; letter-spacing: .5px; }
		.postal-address p { font-size: 12px; }
		.postal-address small { font-size: 8px; }
		.postal-stamp { flex-basis: 40px; width: 40px; height: 49px; }
		.postal-stamp small { font-size: 5px; letter-spacing: .3px; }
		.card-body { padding: 21px 17px; }
		h3 { font-size: 27px; }
		.country-pair { gap: 10px; }
		.country-mark { width: 40px; flex-basis: 40px; }
		.country-mark svg { width: 40px; }
		h4 { font-size: 11px; }
		.postcard-footer { flex-wrap: wrap; padding: 15px 17px; gap: 13px; }
		.collect-button { margin-left: auto; }
		.collection-caption { width: 100%; }
		.card-pagination { margin-left: 0; gap: 6px; }
		.card-pagination button { width: 29px; }
		.reset { font-size: 9px; }
	}
	@media (prefers-reduced-motion: reduce) {
		.card-body { animation: none; }
		.deck-actions button:hover:not(:disabled) { transform: none; }
	}
</style>
