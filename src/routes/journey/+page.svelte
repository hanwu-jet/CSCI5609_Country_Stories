<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { asset, resolve } from '$app/paths';
	import * as d3 from 'd3';
	import CountryJar from '../../lib/journey/CountryJar.svelte';
	import CountryBadge from '../../lib/journey/CountryBadge.svelte';
	import JourneyCharts from '../../lib/journey/JourneyCharts.svelte';
	import PatternStory from '../../lib/journey/PatternStory.svelte';
	import CountrySurvey from '../../lib/journey/CountrySurvey.svelte';
	import FactorGlyphs from '../../lib/explorer/FactorGlyphs.svelte';
	import { explorer } from '../../lib/explorer/state.svelte';
	import type { Country, ExplorerData } from '../../lib/explorer/types';
	import { atYear, dollars, score, signed, trajectorySummary, incomeNeighbour, SNAPSHOT_YEAR } from '../../lib/journey/storyData';

	let data = $state<ExplorerData | null>(null);
	let error = $state('');
	let selected = $state<string | null>(null);
	let comparisonName = $state('');
	let query = $state('');
	let year = $state(SNAPSHOT_YEAR);
	let compareYear = $state(SNAPSHOT_YEAR);
	let compareMode = $state<'history' | 'relationship'>('history');
	let scrollY = $state(0);
	let heroHeight = $state(800);
	let chapter = $state('snapshot');
	let showAbout = $state(false);
	let showSurvey = $state(false);
	let mounted = $state(false);
	let sourceDialog: HTMLDialogElement;
	let historyChart = $state<{ playStory: () => void; pauseStory: () => void }>();
	let historyEntered = false;
	type Flight = { country: Country; from: 'jar' | 'snapshot'; to: 'snapshot' | 'history'; year: number; x: number; y: number; size: number };
	let flight = $state<Flight | null>(null);
	let flightFrame = 0;
	let flightSerial = 0;
	let finishFlight: ((arrived: boolean) => void) | undefined;
	const chapters = [{id:'snapshot', label:'Meet'}, {id:'history',label:'Through time'}, {id:'comparison',label:'Compare'}, {id:'patterns',label:'Patterns'}];
	let chapterProgress = $derived(Math.max(0, chapters.findIndex(item => item.id === chapter)) / (chapters.length - 1) * 100);
	let country = $derived(data?.countries.find(c => c.whrName === selected) ?? null);
	let comparison = $derived(data?.countries.find(c => c.whrName === comparisonName) ?? null);
	let point = $derived(atYear(country));
	let summary = $derived(country ? trajectorySummary(country) : null);
	let comparisonNarrative = $derived.by(() => {
		if (!data || !country) return null;
		const paired = data.countries.flatMap((candidate) => {
			const observation = atYear(candidate);
			return observation && observation.gdp != null && observation.gdp > 0 && Number.isFinite(observation.ladder)
				? [{ candidate, observation }]
				: [];
		});
		const medianGdp = d3.median(paired, ({ observation }) => observation.gdp);
		const medianLadder = d3.median(paired, ({ observation }) => observation.ladder);
		const observation = atYear(country);
		if (!observation || observation.gdp == null || medianGdp == null || medianLadder == null) return null;
		return {
			gdp: observation.gdp,
			medianGdp,
			gdpMultiple: observation.gdp / medianGdp,
			ladder: observation.ladder,
			medianLadder,
			ladderDifference: observation.ladder - medianLadder
		};
	});
	let neighbour = $derived(country && data ? incomeNeighbour(country, data.countries) : null);
	let matches = $derived(query.trim() && data ? data.countries.filter(c => `${c.name} ${c.whrName} ${c.iso3 ?? ''}`.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 6) : []);
	let explorerUrl = $derived(`${resolve('/explorer')}?view=trajectories&basis=change&country=${encodeURIComponent(selected ?? '')}&compare=${encodeURIComponent([selected, comparisonName].filter(Boolean).join('|'))}`);
	let snapshotGap = $derived(atYear(country, compareYear) && atYear(comparison, compareYear) ? atYear(comparison, compareYear)!.ladder - atYear(country, compareYear)!.ladder : null);

	onMount(() => {
		mounted = true;
		const controller = new AbortController();
		fetch(asset('data/explorer.json'), {signal:controller.signal}).then(r => { if(!r.ok) throw Error('The country data could not be loaded.'); return r.json(); }).then(value => data = value).catch(e => {if(e.name !== 'AbortError') error = e.message;});
		return () => { controller.abort(); cancelFlight(); };
	});

	$effect(() => {
		if (!mounted || !country) return;
		const observer = new IntersectionObserver(entries => {
			for(const entry of entries) if(entry.isIntersecting) chapter = entry.target.id;
		}, {rootMargin:'-20% 0px -55% 0px', threshold:0});
		for(const id of chapters.map(c => c.id)) {const el = document.getElementById(id); if(el) observer.observe(el);}
		return () => observer.disconnect();
	});

	function choose(name: string) {
		if(!data?.countries.some(c => c.whrName === name)) return;
		cancelFlight();
		if(selected !== name) { historyEntered = false; comparisonName = ''; year = SNAPSHOT_YEAR; compareYear = SNAPSHOT_YEAR; }
		selected = name; query = ''; explorer.selected = name; explorer.compared = [name, comparisonName].filter(Boolean); explorer.clearFilters();
	}
	function cancelFlight() {
		flightSerial += 1;
		if (flightFrame) cancelAnimationFrame(flightFrame);
		flightFrame = 0;
		flight = null;
		finishFlight?.(false);
		finishFlight = undefined;
	}
	function interruptFlight() { if (flight) cancelFlight(); }
	function markerBox(element: Element | null | undefined) {
		if (!element) return null;
		const box = element.getBoundingClientRect();
		return box.width > 0 && box.height > 0 ? { x: box.left + box.width / 2, y: box.top + box.height / 2, size: Math.max(box.width, box.height) } : null;
	}
	async function go(id: string) {
		cancelFlight();
		historyChart?.pauseStory();
		const serial = flightSerial;
		const name = selected;
		const from = id === 'snapshot' ? 'jar' : id === 'history' ? 'snapshot' : null;
		const jarMarble = from === 'jar' ? [...document.querySelectorAll('[data-jar-country]')].find(node => node.getAttribute('data-jar-country') === name) : null;
		const origin = markerBox(from === 'jar' ? jarMarble?.querySelector('.country-badge') : from ? document.querySelector(`[data-story-marker="${from}"]`) : null);
		const beginningHistory = id === 'history' && !historyEntered;
		if (beginningHistory && country && data) {
			const first = country.series.filter(p => Number.isFinite(p.ladder) && data!.years.includes(p.y)).sort((a, b) => a.y - b.y)[0];
			if (first) year = first.y;
		}
		await tick();
		if (serial !== flightSerial || name !== selected) return;
		const section = document.getElementById(id);
		if (!section) return;
		const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const destination = from ? markerBox(section.querySelector(`[data-story-marker="${id}"]`)) : null;
		const focusHeading = () => document.getElementById(`${id}-heading`)?.focus({ preventScroll: true });
		// No marker is invented when this country's observation is missing, or the
		// user navigates from a chapter that does not have a visible source marble.
		if (!country || !from || !origin || !destination || reduceMotion || origin.y < 0 || origin.y > innerHeight) {
			section.scrollIntoView({ behavior: reduceMotion ? 'instant' : 'smooth', block: 'start' });
			focusHeading();
			if (beginningHistory) {
				historyEntered = true;
				// A missing snapshot must not prevent a country with real history from playing.
				// Reduced-motion readers can start discrete playback with the existing Play button.
				if (!reduceMotion) historyChart?.playStory();
			}
			return;
		}
		const startScroll = window.scrollY;
		const padding = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
		const endScroll = Math.max(0, Math.min(document.documentElement.scrollHeight - innerHeight, startScroll + section.getBoundingClientRect().top - padding));
		const endY = destination.y + startScroll - endScroll;
		flight = { country, from, to: id as 'snapshot' | 'history', year: SNAPSHOT_YEAR, ...origin };
		await tick();
		if (serial !== flightSerial) return;
		const arrived = await new Promise<boolean>(resolve => {
			finishFlight = resolve;
			let started: number | undefined;
			const frame = (time: number) => {
				if (serial !== flightSerial || !flight) { resolve(false); return; }
				started ??= time;
				const t = Math.min(1, (time - started) / 1150);
				const u = t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
				const lift = Math.sin(Math.PI * t);
				window.scrollTo({ top: startScroll + (endScroll - startScroll) * u, behavior: 'instant' });
				flight.x = origin.x + (destination.x - origin.x) * u;
				flight.y = origin.y + (endY - origin.y) * u - lift * 42;
				flight.size = origin.size + (destination.size - origin.size) * u + lift * 15;
				if (t < 1) flightFrame = requestAnimationFrame(frame);
				else { flightFrame = 0; finishFlight = undefined; flight = null; resolve(true); }
			};
			flightFrame = requestAnimationFrame(frame);
		});
		if (!arrived || serial !== flightSerial || name !== selected) return;
		focusHeading();
		if (beginningHistory) {
			historyEntered = true;
			await tick();
			historyChart?.playStory();
		}
	}
	function compare(name: string) {
		comparisonName = name === selected ? '' : name;
		explorer.compared = [selected, comparisonName].filter((n): n is string => !!n);
	}
	function chooseRandom() {
		if(!data) return;
		const available = data.countries.filter(c => c.whrName !== selected);
		choose(available[Math.floor(Math.random() * available.length)].whrName);
	}
	function openAbout() { showAbout = true; sourceDialog.showModal(); }
</script>

<svelte:head>
	<title>A world in a jar · Money & Happiness</title>
	<meta name="description" content="Pick a country from a jar of glass marbles. Follow its income and happiness through time, compare another country, and discover shared patterns." />
</svelte:head>
<svelte:window bind:scrollY onpointerdown={interruptFlight} onwheel={interruptFlight} ontouchstart={interruptFlight} onresize={interruptFlight} onkeydown={interruptFlight} />

<main class="journey">
	<section class="opening" id="jar" bind:clientHeight={heroHeight}>
		<header class="masthead"><button class="text-button" onclick={openAbout}>About the data</button></header>
		<div class="opening-body">
			<div class="invitation">
				<h1>More money.<br/>More <em>happiness?</em></h1>
				<p class="intro">Every marble is a country.<br/>Pick one. See where its story takes you.</p>
				<div class="entry-options">
					<button class="survey-launch" aria-labelledby="survey-action" aria-describedby="survey-benefit" aria-haspopup="dialog" onclick={() => showSurvey = true}>
						<svg class="survey-symbol" viewBox="0 0 56 56" fill="none" stroke-linejoin="round" aria-hidden="true">
							<path d="M28 3 53 21 43 51 13 51 3 21Z M28 3V29L53 21M28 29 43 51M28 29 13 51M28 29 3 21" stroke="#bef0ea" stroke-opacity=".5" stroke-width="1.25"/>
							<g class="mini-glyph">
								<path d="M28 7 42 24 40 46 21 39 6 22Z" stroke="#d8fff5" stroke-width="2" fill="#87edc5" fill-opacity=".38"/>
								<circle cx="28" cy="7" r="3.2" fill="#fff"/>
								<circle cx="42" cy="24" r="3" fill="#ffdb76"/>
								<circle cx="40" cy="46" r="3" fill="#ffa985"/>
								<circle cx="21" cy="39" r="3" fill="#ddceff"/>
								<circle cx="6" cy="22" r="3" fill="#c4f690"/>
							</g>
						</svg>
						<span class="survey-copy">
							<strong id="survey-action">Take the country survey</strong>
							<span id="survey-benefit">Find 3 matches with hand gestures</span>
						</span>
						<svg class="survey-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12h16m-7-7 7 7-7 7"/></svg>
					</button>
					<div class="direct-choice">
						<form class="country-search" onsubmit={e => {e.preventDefault(); if(matches.length) choose(matches[0].whrName);}}>
							<label class="sr-only" for="country-search">Have a place in mind?</label>
							<div class="search-field"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="10" cy="10" r="6.5"/><path d="m15 15 5 5"/></svg><input id="country-search" type="search" placeholder="Find a country…" bind:value={query} autocomplete="off" onkeydown={e => {if(e.key === 'Escape') query = '';}} /><button type="submit" aria-label="Select first matching country" disabled={!matches.length}>Find</button></div>
							{#if query.trim()}<div class="search-results" role="group" aria-label="Matching countries">{#each matches as match}<button type="button" onclick={() => choose(match.whrName)}><span>{match.name}</span><small>{match.region}</small></button>{:else}<p>No matching country. Try its English name.</p>{/each}</div>{/if}
						</form>
						<button class="random" type="button" onclick={chooseRandom} disabled={!data}>
							<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
								<path d="M3 6h2c6 0 8 12 14 12h2m-3-3 3 3-3 3M3 18h2c2 0 3-1 5-4m4-5c2-2 3-3 5-3h2m-3-3 3 3-3 3"/>
							</svg>
							Pick one for me
						</button>
					</div>
				</div>
			</div>
			<div class="jar-stage">
				{#if data}<CountryJar countries={data.countries} {selected} onselect={choose} year={SNAPSHOT_YEAR} identityInFlight={flight?.from === 'jar'} />{:else if error}<p class="load-message" role="alert">{error} <button onclick={() => location.reload()}>Try again</button></p>{:else}<div class="load-message" role="status">Gathering the world…</div>{/if}
			</div>
		</div>
		<div class="choice-space" aria-live="polite">
			{#if country}<div class="chosen-ticket"><div><span class="ticket-label">YOU PICKED</span><strong>{country.name}</strong></div><div class="ticket-score"><b>{point ? score(point.ladder) : '—'}</b><span>happiness / 10</span></div><div class="ticket-income"><b>{dollars(point?.gdp)}</b><span>GDP per capita · PPP</span></div><button class="primary" onclick={() => go('snapshot')}>Follow its story</button></div>{:else}<p class="first-hint">A small invitation to explore a big question.</p>{/if}
		</div>
		<p class="opening-foot">{data?.countries.length ?? 167} countries · latest survey window: 2023–25</p>
	</section>

	{#if data && country}
		<nav class="story-nav" class:visible={scrollY > heroHeight - 70} inert={scrollY <= heroHeight - 70} aria-label="Your country story">
			<button class="nav-country" onclick={() => go('jar')}>{country.name}<span>Change country</span></button>
			<div class="story-progress" style={`--progress:${chapterProgress}%`} role="progressbar" aria-label="Story progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(chapterProgress)}>
				<div class="story-progress-labels">{#each chapters as item}<span class:current={chapter === item.id} aria-current={chapter === item.id ? 'step' : undefined}>{item.label}</span>{/each}</div>
			</div>
		</nav>
		<section class="chapter snapshot" id="snapshot">
			<div class="chapter-inner two-column">
				<div class="narration"><p class="eyebrow">ONE COUNTRY. TWO NUMBERS.</p><p class="chapter-question">What does {country.name} look like today?</p><h2 id="snapshot-heading" tabindex="-1">Meet<br/><em>{country.name}.</em></h2><p class="region">{country.region}</p>
					<div class="big-numbers"><div><strong>{point ? score(point.ladder) : '—'}<small>/ 10</small></strong><span>Life evaluation</span></div><div><strong>{dollars(point?.gdp)}</strong><span>GDP per capita · PPP</span></div></div>
					<p class="body-copy">{#if point?.gdp}Where does it sit among other countries? Each dot is a country in the same survey window.{:else}This country is missing {point ? 'GDP' : 'a survey observation'} in the latest window. We keep that gap visible. Its available history is just below.{/if}</p>
					<p class="quiet-note">2023–25 survey window. GDP per capita measures economic output per person, not personal salary.</p>
				</div>
				<div class="plot-surface"><JourneyCharts {country} countries={data.countries} years={data.years} mode="relationship" year={SNAPSHOT_YEAR} showReadout={false} storyIdentity identityInFlight={flight?.to === 'snapshot' || flight?.from === 'snapshot'} /></div>
			</div>
		</section>
		{#if comparisonNarrative}
			<section class="narrative-bridge" aria-label="Country comparison summary">
				<p class="narrative-statement">
					<span class="gdp-statement"><b>{country.name}</b> has {dollars(comparisonNarrative.gdp)} GDP per person, {comparisonNarrative.gdpMultiple.toFixed(1)}× the median.</span>
					<span class="statement-divider" aria-hidden="true">·</span>
					<span class="life-statement">Life evaluation is <b>{score(comparisonNarrative.ladder)}</b>, {Math.abs(comparisonNarrative.ladderDifference).toFixed(2)} points {comparisonNarrative.ladderDifference >= 0 ? 'above' : 'below'} the median.</span>
				</p>
			</section>
		{/if}
		<section class="chapter history" id="history">
			<div class="chapter-inner"><div class="section-intro"><p class="eyebrow">FOLLOW THE CHANGE</p><h2 id="history-heading" tabindex="-1">Getting richer.<br/><em>Getting happier?</em></h2>
				{#if summary}<p>Across {summary.first.y - 2}–{String(summary.first.y).slice(2)} to {summary.last.y - 2}–{String(summary.last.y).slice(2)}, {country.name}’s GDP per capita changed by <b>{signed(summary.gdpChange, 1)}%</b>. Its happiness score changed by <b>{signed(summary.happinessChange)} points</b>. Watch how the two paths unfolded.</p>{:else}<p>There are not enough paired observations to summarize a change for {country.name}. The charts show what is available, with gaps left open.</p>{/if}
			</div><div class="plot-surface wide"><JourneyCharts {country} countries={data.countries} years={data.years} mode="history" {year} onyear={v => year = v} storyIdentity identityInFlight={flight?.to === 'history'} bind:this={historyChart} /></div>
		</div>
		</section>
		<section class="chapter comparison" id="comparison">
			<div class="chapter-inner"><div class="section-intro"><p class="eyebrow">A SECOND PERSPECTIVE</p><p class="chapter-question">Is {country.name}’s path unusual?</p><h2 id="comparison-heading" tabindex="-1">Every story needs<br/><em>a little context.</em></h2><p>Choose another country. Follow their paths together, or compare their positions in the same survey window.</p></div>
				<div class="comparison-picker"><span class="country-tag">{country.name}</span><span class="versus">with</span><label class="choose-peer"><span class="sr-only">Compare with another country</span><select aria-label="Compare with another country" value={comparisonName} onchange={e => compare(e.currentTarget.value)}><option value="">Choose a country</option>{#each data.countries.filter(c => c.whrName !== selected) as other}<option value={other.whrName}>{other.name}</option>{/each}</select></label>{#if comparison}<button class="text-button" onclick={() => compare('')}>Clear</button>{/if}</div>
				{#if !comparison}<div class="peer-invitation"><div class="pair-art" aria-hidden="true"><i></i><i></i></div>{#if neighbour}<p>Try <b>{neighbour.name}</b>, the country with the closest GDP per capita in this snapshot.</p><button class="secondary" onclick={() => compare(neighbour!.whrName)}>Compare with {neighbour.name}</button>{:else}<p>Pick any country from the list to put its history beside {country.name}.</p>{/if}</div>{:else}
					<div class="comparison-toolbar"><div class="view-switch" role="group" aria-label="Comparison view"><button class:active={compareMode === 'history'} aria-pressed={compareMode === 'history'} onclick={() => compareMode = 'history'}>Through time</button><button class:active={compareMode === 'relationship'} aria-pressed={compareMode === 'relationship'} onclick={() => compareMode = 'relationship'}>Income &amp; happiness</button></div>{#if compareMode === 'relationship'}<label class="snapshot-year">Survey window <select value={compareYear} onchange={e => compareYear = +e.currentTarget.value}>{#each data.years as y}<option value={y}>{y - 2}–{String(y).slice(2)}</option>{/each}</select></label>{/if}</div>
					<div class="plot-surface wide"><JourneyCharts {country} {comparison} countries={data.countries} years={data.years} mode={compareMode} year={compareYear} onyear={v => compareYear = v} /></div>
					{#if snapshotGap !== null}<p class="comparison-note">In {compareYear - 2}–{String(compareYear).slice(2)}, {comparison.name}’s life evaluation was <b>{Math.abs(snapshotGap).toFixed(2)} points {snapshotGap >= 0 ? 'higher' : 'lower'}</b> than {country.name}’s. The chart shows the observations; it does not establish what caused the difference.</p>{/if}
				{/if}
				<div class="factor-inner"><p>Six factors offer another way to compare the countries you selected. These profiles are fixed 2019–25 model-contribution averages, independent of the time slider.</p><FactorGlyphs {data} readOnly /></div>
			</div>
		</section>
		<section class="chapter patterns" id="patterns"><div class="chapter-inner"><p class="eyebrow">FROM ONE STORY TO MANY</p><p class="chapter-question">Which countries moved in similar directions?</p><h2 id="patterns-heading" tabindex="-1">Different countries.<br/><em>Shared directions.</em></h2><PatternStory {data} {country} oncompare={name => {compare(name); go('comparison');}} /></div></section>
		<section class="outro"><p class="eyebrow">KEEP THE QUESTION OPEN</p><h2>There’s more<br/>inside the jar.</h2><p>Explore six countries together, inspect the factors, or try drawing a trajectory before seeing the answer.</p><div class="outro-actions"><a class="primary" href={explorerUrl}>Open the full Explorer</a><a class="secondary" href={`${resolve('/bonus')}?mode=draw`}>Try Draw the Ending</a><button class="text-button" onclick={() => go('jar')}>Pick another marble</button></div><p class="source-foot">World Happiness Report 2026 · World Bank WDI · <button class="text-button" onclick={openAbout}>Sources &amp; design notes</button></p></section>
	{/if}
</main>

	<CountrySurvey {data} bind:open={showSurvey} onselect={choose} />

{#if flight}
	<div class="travelling-marble" aria-hidden="true" style={`left:${flight.x}px;top:${flight.y}px;width:${flight.size}px;height:${flight.size}px`}>
		<CountryBadge country={flight.country} year={flight.year} size={flight.size} />
		<span>{flight.country.name}</span>
	</div>
{/if}

<dialog bind:this={sourceDialog} onclose={() => showAbout = false} aria-labelledby="about-title">
	<div class="dialog-top"><h2 id="about-title">Behind the marbles</h2><button aria-label="Close data notes" onclick={() => sourceDialog.close()}>×</button></div>
	{#if showAbout}<p>Each marble represents one of the 167 countries in the project’s existing dataset. The opening uses the 2023–25 survey window (recorded as 2025).</p><p><b>Size in the jar:</b> GDP per capita in purchasing-power-adjusted dollars. Marble area uses a logarithmic scale so both lower- and higher-income countries remain selectable. Twice the area does not mean twice the GDP.</p><p><b>Color:</b> average life evaluation, from lower violet to higher yellow-green. Missing happiness is gray; a dashed outline marks unavailable GDP. The etched flag patterns identify countries; their original national colors are not used. Position and motion inside the jar carry no data meaning.</p><p>The latest window has paired GDP and happiness for 144 countries. Twenty countries have no observation in this window, and three more have happiness but no GDP. Earlier observations remain available in their histories.</p><p>Years label the end of overlapping three-year survey windows. Missing observations are not filled. Country averages do not describe every resident, and these visualizations show associations, not causal effects.</p><p>Interaction inspiration: <a href="https://pudding.cool/2025/04/wine-animals/" target="_blank" rel="noreferrer">The Pudding’s wine bottles</a> for choosing an object before analyzing it, and <a href="https://pudding.cool/2022/12/yard-sale/" target="_blank" rel="noreferrer">Yard-sale model</a> for unfolding a complex idea a step at a time. Artwork and implementation here are original.</p>{/if}
</dialog>

<style>
	.travelling-marble{position:fixed;z-index:60;pointer-events:none;transform:translate(-50%,-50%);filter:drop-shadow(0 5px 9px #17394a25);will-change:left,top;}
	.entry-options { width: min(100%, 372px); container-type: inline-size; }
	.invitation .survey-launch {
		display: flex; align-items: center; width: 100%; gap: 15px; text-align: left;
		padding: 16px 19px; border: 0; border-radius: 18px; color: #fff;
		background: linear-gradient(110deg, #075f64, #087d7c);
		box-shadow: 0 6px 15px -7px #0e626866, inset 0 1px 0 #ffffff25;
		transition: transform .2s ease, box-shadow .2s ease;
	}
	.survey-symbol { flex: 0 0 45px; width: 45px; }
	.mini-glyph { transform-origin: 28px 29px; transition: transform .38s cubic-bezier(.2, .9, .33, 1.5); }
	.survey-copy { display: flex; flex-direction: column; gap: 5px; }
	.survey-copy strong { font: 600 18px/1.18 Arial, sans-serif; letter-spacing: -.3px; }
	.survey-copy span { font: 400 13.5px/1.3 Arial, sans-serif; color: #d9f6ef; }
	.survey-arrow { width: 22px; margin-left: auto; flex: none; transition: transform .22s ease; }
	.survey-launch:is(:hover, :focus-visible) { transform: translateY(-2px); box-shadow: 0 10px 22px -9px #09525888; }
	.survey-launch:is(:hover, :focus-visible) .survey-arrow { transform: translateX(3px); }
	.survey-launch:is(:hover, :focus-visible) .mini-glyph { transform: scale(1.1) rotate(8deg); }
	.survey-launch:active { transform: translateY(0); }
	.direct-choice { display: flex; align-items: center; gap: 20px; margin-top: 18px; }
	.country-search { position: relative; min-width: 0; flex: 1; text-align: left; }
	.search-field { display: flex; align-items: center; gap: 8px; min-height: 39px; border-bottom: 1px solid #afc4cb; }
	.search-field:focus-within { border-color: #087e84; box-shadow: 0 1px #087e84; }
	.search-field input:focus-visible { outline: none; }
	.search-field svg { fill: none; stroke: #587682; stroke-width: 1.7; flex-shrink: 0; }
	.search-field input { width: 100%; min-width: 0; background: transparent; border: 0; font: 15px Arial, sans-serif; color: var(--ink); padding: 7px 0; }
	.search-field input::placeholder { color: #58717d; }
	.search-field input:placeholder-shown + button { display: none; }
	.search-field > button { border: 0; background: none; font: 600 13px Arial, sans-serif; color: var(--teal); padding: 7px 2px; }
	.invitation .random {
		display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; gap: 7px;
		min-height: 38px; border-radius: 24px; padding: 8px 14px; border: 1px solid #bfd3d9;
		color: #375865; background: #ffffffa6; font: 500 14px/1.2 Arial, sans-serif;
		transition: background .18s, border-color .18s, color .18s;
	}
	.random:hover { border-color: #7da9af; background: #fff; color: #075f64; }
	@container (max-width: 350px) {
		.invitation .survey-launch { padding: 14px; gap: 11px; }
		.survey-symbol { width: 37px; flex-basis: 37px; }
		.survey-copy strong { font-size: 16px; }
		.survey-copy span { font-size: 12.5px; }
		.survey-arrow { width: 17px; }
		.direct-choice { gap: 13px; }
		.search-field input { font-size: 14px; }
		.invitation .random { font-size: 13px; padding: 8px 10px; }
	}
	@container (max-width: 308px) {
		.survey-arrow { display: none; }
	}
	@media (max-width: 760px) {
		.entry-options { margin: 0 auto; }
		.direct-choice { margin-top: 12px; }
	}
	.travelling-marble span{position:absolute;top:calc(100% + 8px);left:50%;transform:translateX(-50%);white-space:nowrap;padding:5px 10px;border-radius:20px;background:#fffffff2;color:#17394a;font:600 13px/1.3 Arial,Helvetica,sans-serif;box-shadow:0 2px 12px #17394a0c;}
	:global(body:has(.journey)){margin:0;background:#f8fbfc;color:#142c3d;}
	:global(html:has(.journey)){scroll-padding-top:78px;}
	.journey{--ink:#142c3d;--teal:#087e84;--coral:#c6664c;--muted:#58707a;font-family:Arial,Helvetica,sans-serif;overflow-x:clip;}
	.journey :global(*){box-sizing:border-box;}.journey :global(button),.journey :global(input),.journey :global(select){font:inherit;}.journey :global(button),.journey :global(a){-webkit-tap-highlight-color:transparent;}.journey :global(button){cursor:pointer;}.journey :global(button:disabled){opacity:.5;cursor:default;}.journey :global(:focus-visible){outline:3px solid #288c9b;outline-offset:5px;}.journey :global(h2:focus){outline:none;}
	.opening{min-height:100svh;max-width:1600px;margin:auto;display:flex;flex-direction:column;padding:0 4.5vw;background:radial-gradient(ellipse at 75% 48%,#e9f4f7 0%,transparent 50%);}
	.masthead{height:64px;flex-shrink:0;display:flex;align-items:center;justify-content:flex-end;}
	.text-button{background:transparent;border:0;color:#476773;font-size:14px;text-decoration:underline;text-underline-offset:4px;padding:7px 0;}.masthead>.text-button{font-size:14px;text-decoration:none;}.opening-body{flex:1;display:grid;grid-template-columns:minmax(280px,.78fr) minmax(0,1.55fr);align-items:center;gap:20px;max-width:1260px;width:100%;margin:auto;}.invitation{padding:28px 0 20px;position:relative;z-index:2;}.eyebrow{font-size:12px;font-weight:bold;letter-spacing:2.2px;margin:0 0 24px;color:#52727d;}.invitation h1{font:normal clamp(42px,4.12vw,58px)/1.04 Georgia,'Times New Roman',serif;letter-spacing:-.04em;margin:0;color:#17394a;}em{font-weight:normal;color:var(--teal);}.intro{font-size:18px;line-height:1.65;color:#4d6875;margin:24px 0 28px;}.search-results{position:absolute;left:0;top:100%;width:min(380px,85vw);padding:8px;background:#fff;border:1px solid #d6e3e8;box-shadow:0 12px 30px #183c4c17;z-index:10;border-radius:10px;}.search-results button{display:flex;flex-direction:column;text-align:left;width:100%;padding:10px 12px;border:0;background:#fff;color:var(--ink);gap:4px;border-radius:6px;}.search-results button:hover{background:#edf6f6;}.search-results small{font-size:12px;color:var(--muted);}.search-results p{font-size:14px;line-height:1.5;padding:5px;}.jar-stage{min-width:0;position:relative;}.load-message{min-height:430px;display:flex;align-items:center;justify-content:center;color:var(--muted);}
	.choice-space{min-height:103px;display:flex;align-items:center;justify-content:center;width:100%;margin:12px auto 0;}.chosen-ticket{display:flex;align-items:center;gap:32px;background:#fff;border:1px solid #c9dedf;box-shadow:0 6px 24px #355f7110;padding:17px 23px;border-radius:14px;max-width:900px;width:100%;animation:appear 230ms ease;}.chosen-ticket>div{display:flex;flex-direction:column;gap:5px;}.ticket-label{font-size:10px;letter-spacing:1.6px;color:var(--muted);}.chosen-ticket strong{font:normal 25px Georgia,serif;}.chosen-ticket b{font-size:19px;font-weight:500;}.chosen-ticket span:not(.ticket-label){font-size:12px;color:var(--muted);}.chosen-ticket .primary{margin-left:auto;}.first-hint{color:#69818b;font:italic 17px Georgia,serif;}.opening-foot{text-align:center;font-size:12px;letter-spacing:.3px;color:#65808b;margin:8px 0 20px;}
	.primary,.secondary{display:inline-flex;align-items:center;justify-content:center;border-radius:100px;padding:14px 23px;min-height:48px;text-decoration:none;font-size:15px;font-weight:600;white-space:nowrap;}.primary{background:#153f4e;color:#fff;border:1px solid #153f4e;}.primary:hover{background:#087e84;border-color:#087e84;}.secondary{background:#fff;color:#194c5b;border:1px solid #b9ced3;}.secondary:hover{background:#edf6f6;}
	.story-nav{position:sticky;top:0;z-index:20;display:flex;justify-content:space-between;align-items:center;height:68px;padding:0 max(5vw,calc((100vw - 1200px)/2));background:#f8fbfcf0;backdrop-filter:blur(14px);border-bottom:1px solid #d6e4e8;opacity:0;pointer-events:none;transition:opacity 150ms;margin-bottom:-68px;}.story-nav.visible{opacity:1;pointer-events:none;}.nav-country{border:0;background:none;color:var(--ink);text-align:left;font-size:16px;font-weight:600;display:flex;flex-direction:column;gap:4px;pointer-events:auto;cursor:pointer;}.nav-country span{font-size:11px;font-weight:normal;color:var(--muted);}.story-nav>div{display:flex;gap:24px;}.story-nav>div span{border-bottom:2px solid transparent;color:#66818c;padding:22px 0;font-size:14px;}.story-nav>div span.current{color:#0a6873;border-color:#0a7e84;}
	.chapter{padding:110px 5vw 80px;min-height:calc(100svh - 68px);scroll-margin-top:0;}.chapter-inner{max-width:1130px;margin:auto;}.two-column{display:grid;grid-template-columns:minmax(260px,.8fr) minmax(0,1.4fr);gap:65px;align-items:center;}.chapter h2,.outro h2{font:normal clamp(35px,4vw,53px)/1.1 Georgia,serif;letter-spacing:-1.6px;margin:0 0 24px;}.chapter .eyebrow{margin-bottom:20px;}.chapter-question{margin:0 0 15px;color:#08737d;font:600 15px/1.45 Arial,sans-serif;letter-spacing:.01em;}.region{color:#69828d;font-size:15px;margin:-9px 0 30px;}.big-numbers{display:flex;flex-direction:column;gap:22px;padding:10px 0 22px;}.big-numbers>div{display:flex;flex-direction:column;gap:7px;}.big-numbers strong{font:normal 36px/1.1 Georgia,serif;font-variant-numeric:tabular-nums;}.big-numbers small{font:normal 17px Arial,sans-serif;color:#84949d;margin-left:7px;}.big-numbers span{font-size:14px;color:#5b7580;}.body-copy{font-size:17px;line-height:1.65;max-width:390px;color:#466573;}.quiet-note{font-size:13px;line-height:1.6;color:#647e8a;margin-bottom:24px;}.plot-surface{background:#fff;border:1px solid #e1e9ed;border-radius:18px;padding:22px 12px 14px;box-shadow:0 15px 45px #143c4d06;min-width:0;}.wide{padding:24px 30px;}.history{background:#edf5f6;}.section-intro{max-width:760px;margin:0 auto 34px;text-align:center;}.section-intro>p:not(.eyebrow){font-size:17px;line-height:1.7;color:#476573;max-width:650px;margin:0 auto;}.section-intro .chapter-question{font-size:15px;line-height:1.45;color:#08737d;margin:0 auto 15px;}.section-intro b{font-weight:600;color:#164653;}.comparison-picker{display:flex;align-items:center;justify-content:center;gap:15px;flex-wrap:wrap;margin:30px 0;}.country-tag{border-radius:100px;background:#e5f2f2;color:#087e84;padding:14px 23px;font-size:17px;font-weight:600;}.versus{font:italic 20px Georgia,serif;color:#778d97;}.choose-peer select,.snapshot-year select{appearance:none;background:#fff url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8'%3E%3Cpath d='m1 1 5 5 5-5' fill='none' stroke='%23577480' stroke-width='1.5'/%3E%3C/svg%3E") right 14px center/12px 8px no-repeat;color:#aa543e;border:1px solid #dac9c2;border-radius:100px;padding:14px 40px 14px 23px;font-size:16px;max-width:100%;}.comparison-toolbar{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:16px;margin-bottom:20px;}.view-switch{display:flex;gap:4px;padding:4px;border:1px solid #dae5e8;border-radius:30px;background:#ecf3f5;}.view-switch button{border:0;border-radius:24px;padding:10px 17px;color:#587580;background:transparent;font-size:14px;}.view-switch button.active{background:#fff;color:#173e50;box-shadow:0 2px 5px #153d5010;}.snapshot-year{font-size:14px;color:#577580;display:flex;align-items:center;gap:10px;}.snapshot-year select{padding:9px 36px 9px 13px;font-size:14px;border-color:#c3d4db;color:#224c60;}.peer-invitation{display:flex;flex-direction:column;align-items:center;text-align:center;min-height:270px;justify-content:center;background:#eff5f6;border-radius:18px;padding:25px;}.peer-invitation p{color:#58737d;font-size:16px;line-height:1.6;max-width:460px;}.pair-art{height:72px;display:flex;align-items:center;gap:15px;}.pair-art i{display:block;width:51px;height:51px;border-radius:50%;background:radial-gradient(circle at 32% 25%,#b6e8e5,#087f87 65%,#065966);box-shadow:3px 6px 12px #143f4720;}.pair-art i+i{width:60px;height:60px;background:radial-gradient(circle at 32% 25%,#f9d4bb,#c66b50 65%,#9c543e);}.comparison-note{font-size:15px;line-height:1.7;color:#59737f;margin:22px auto;max-width:780px;}.factor-disclosure{margin-top:32px;border-top:1px solid #d9e4e9;padding-top:20px;}.factor-disclosure summary{cursor:pointer;color:#446976;font-size:15px;padding:7px 0;}.factor-inner{max-width:800px;margin:22px auto;background:#fff;padding:24px;border:1px solid #dce7e8;border-radius:16px;}.factor-inner>p{color:#57737d;line-height:1.7;font-size:15px;}.patterns{background:#edf5f6;}.patterns>div>.eyebrow,.patterns>div>h2{text-align:center;}.patterns>div>h2{margin-bottom:42px;}
	.outro{padding:95px 24px 35px;text-align:center;background:#173d4d;color:#fff;}.outro .eyebrow{color:#afc7d0;}.outro h2{font-size:52px;}.outro>p:not(.eyebrow):not(.source-foot){font-size:17px;line-height:1.7;color:#c1d2d9;max-width:540px;margin:0 auto 30px;}.outro-actions{display:flex;justify-content:center;gap:14px;flex-wrap:wrap;}.outro .primary{background:#e1f0e9;color:#173f4e;border-color:#e1f0e9;}.outro .secondary{background:transparent;border-color:#75939f;color:#e8f2f5;}.outro .text-button{color:#c7dbe2;}.source-foot{font-size:12px;color:#9fb8c3;margin-top:75px;}.source-foot .text-button{font-size:12px;}
	dialog{max-width:620px;width:calc(100% - 36px);max-height:85svh;border:1px solid #bdcfd5;border-radius:18px;padding:26px 30px;color:#274c5c;font:16px/1.7 Arial,sans-serif;box-shadow:0 30px 80px #15334440;}dialog::backdrop{background:#0c273b66;backdrop-filter:blur(5px);}.dialog-top{display:flex;align-items:center;justify-content:space-between;gap:20px;}.dialog-top h2{font:normal 30px Georgia,serif;margin:5px 0;}.dialog-top button{border:0;background:transparent;font-size:30px;color:#50727f;cursor:pointer;padding:2px 8px;}dialog a{color:#077c84;text-underline-offset:3px;}dialog p{margin:18px 0;}.sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0;}
	@keyframes appear{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}
	.story-nav{display:grid;grid-template-columns:1fr auto 1fr;}
	.story-nav .story-progress{grid-column:2;position:relative;display:block;min-width:min(540px,45vw);padding:0 0 16px;}
	.story-progress::before,.story-progress::after{content:'';position:absolute;left:0;bottom:4px;height:3px;border-radius:3px;}
	.story-progress::before{width:100%;background:#d6e5e8;}
	.story-progress::after{width:var(--progress);background:#087e84;transition:width 1000ms ease;}
	.story-progress-labels{position:relative;z-index:1;display:flex;justify-content:space-between;gap:20px;}
	.story-nav .story-progress-labels span{padding:0;border:0;color:#66818c;font-size:14px;}
	.story-nav .story-progress-labels span.current{color:#0a6873;}
	.narrative-bridge{margin:0;padding:42px 24px;text-align:center;background:linear-gradient(145deg,#edf7f5,#f9f4ee);border-top:1px solid #dbe9e6;border-bottom:1px solid #e6e3d9;}
	.narrative-statement{display:flex;justify-content:center;align-items:center;gap:18px;margin:0;color:#466573;font:normal clamp(16px,2vw,22px)/1.45 Georgia,serif;white-space:nowrap;}
	.gdp-statement{color:#087e84;}
	.life-statement{color:#b45f52;}
	.statement-divider{color:#8da4aa;font-size:1.25em;}
	@media(max-width:760px){.narrative-statement{white-space:normal;flex-wrap:wrap;gap:8px 12px;font-size:16px;}}
	@media(min-width:901px){.history .chapter-inner{display:grid;grid-template-columns:minmax(230px,.65fr) minmax(0,1.5fr);gap:28px 48px;align-items:center;}.history .section-intro{text-align:left;margin:0;}.history .section-intro h2{font-size:45px;}.history.chapter{padding-top:100px;padding-bottom:45px;}}
	@media(min-width:901px) and (max-height:780px){.masthead{height:56px;}.intro{margin:20px 0 25px;}.eyebrow{margin-bottom:20px;}.choice-space{min-height:86px;margin-top:0;}.opening-foot{margin:4px 0 12px;}.chosen-ticket{padding:12px 20px;}.opening-body{gap:5px;}}
	@media (min-width: 761px) { .invitation h1 { white-space: nowrap; } }
	@media (min-width: 761px) and (max-width: 1090px) { .intro { font-size: 16px; } }
	@media(max-width:1000px){.opening{padding:0 30px;}.opening-body{grid-template-columns:300px minmax(0,1fr);gap:0;}.two-column{gap:30px;grid-template-columns:280px minmax(0,1fr);}.chosen-ticket{gap:20px;}.wide{padding:20px 14px;}.chapter{padding-left:30px;padding-right:30px;}}
	@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important;}}
</style>
