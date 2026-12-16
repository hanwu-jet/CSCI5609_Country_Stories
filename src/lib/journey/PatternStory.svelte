<script lang="ts">
	import * as d3 from 'd3';
	import { resolve } from '$app/paths';
	import type { Country, ExplorerData } from '../explorer/types';
	import { signed, windowLabel } from '../explorer/util';
	import { buildTrajectoryModel, type Trajectory, type TrajectoryPoint } from '../explorer/trajectories';

	let { data, country, oncompare }: {
		data: ExplorerData;
		country: Country;
		oncompare: (whrName: string) => void;
	} = $props();
	const componentId = $props.id();
	let model = $derived(buildTrajectoryModel(data));
	let home = $derived(model.clusters.find((group) => group.id === model.membership.get(country.whrName)) ?? null);
	let pickedId = $state<string | null>(null);
	let hoveredMember = $state<{ groupId: string; trajectory: Trajectory; point: TrajectoryPoint } | null>(null);
	let selected = $derived(model.clusters.find((group) => group.id === pickedId) ?? home ?? model.clusters[0] ?? null);
	let firstYear = $derived(model.years[0]);
	let lastYear = $derived(model.years.at(-1));
	let period = $derived(firstYear != null && lastYear != null ? `${windowLabel(firstYear)} → ${windowLabel(lastYear)}` : 'Available survey windows');

	// Start with the new country's own group; choosing another card changes only this component.
	$effect(() => {
		pickedId = model.membership.get(country.whrName) ?? model.clusters[0]?.id ?? null;
	});

	let complete = $derived(model.trajectories.filter((trajectory) => trajectory.complete));
	let points = $derived(complete.flatMap((trajectory) => trajectory.points.filter((point): point is TrajectoryPoint => point !== null)));
	let xDomain = $derived([
		Math.floor(Math.min(-20, d3.min(points, (point) => point.gdpChange) ?? 0) / 20) * 20,
		Math.ceil(Math.max(20, d3.max(points, (point) => point.gdpChange) ?? 0) / 20) * 20
	]);
	let yDomain = $derived([
		Math.floor(Math.min(-0.5, d3.min(points, (point) => point.happinessChange) ?? 0) * 2) / 2,
		Math.ceil(Math.max(0.5, d3.max(points, (point) => point.happinessChange) ?? 0) * 2) / 2
	]);
	// Every small multiple uses these same domains, including after another group is chosen.
	let x = $derived(d3.scaleLinear().domain(xDomain).range([39, 216]));
	let y = $derived(d3.scaleLinear().domain(yDomain).range([110, 11]));
	const line = (values: (TrajectoryPoint | null)[]) => d3.line<TrajectoryPoint | null>()
		.defined((point) => point !== null)
		.x((point) => x(point!.gdpChange)).y((point) => y(point!.happinessChange))(values);
	const scaleLabel = (value: number) => `${value > 0 ? '+' : ''}${value}`;

	// Match the clustering metric exactly: one pooled population SD per channel,
	// across complete countries and all windows. Do not normalize each country separately.
	let channelScales = $derived.by(() => {
		const values = [points.map((point) => Math.log1p(point.gdpChange / 100)), points.map((point) => point.happinessChange)];
		return values.map((channel) => {
			const mean = d3.mean(channel) ?? 0;
			return Math.sqrt(d3.mean(channel, (value) => (value - mean) ** 2) ?? 0) || 1;
		});
	});
	let representatives = $derived.by(() => {
		if (!selected) return [];
		const center = selected.centroid;
		return selected.members
			.filter((member) => member.country.whrName !== country.whrName)
			.map((member) => ({
				country: member.country,
				distance: member.points.reduce((sum, point, index) => {
					if (!point) return Infinity;
					return sum
						+ ((Math.log1p(point.gdpChange / 100) - Math.log1p(center[index].gdpChange / 100)) / channelScales[0]) ** 2
						+ ((point.happinessChange - center[index].happinessChange) / channelScales[1]) ** 2;
				}, 0)
			}))
			.sort((a, b) => a.distance - b.distance || a.country.whrName.localeCompare(b.country.whrName, 'en'))
			.slice(0, 2);
	});
	let explorerLink = $derived.by(() => {
		const query = new URLSearchParams({
			view: 'trajectories', basis: 'change', country: country.whrName,
			compare: [country.whrName, ...representatives.map((entry) => entry.country.whrName)].join('|')
		});
		if (selected) query.set('cluster', selected.id);
		if (lastYear != null) query.set('year', String(lastYear));
		return `${resolve('/explorer')}?${query}`;
	});
</script>

<section class="pattern-story" aria-labelledby={`${componentId}-heading`}>
	<header class="story-heading">
		<h2 id={`${componentId}-heading`}>
			{#if home}{country.name} is grouped under “{home.label}”.
			{:else}{country.name} doesn’t have enough data to join a pattern.{/if}
		</h2>
		{#if home}
			<p>These groups describe changes over time. Choose a pattern to explore the countries behind it.</p>
		{:else}
			<p>At least one survey window lacks GDP or happiness data. {country.name} remains unclassified; you can still explore the groups below.</p>
		{/if}
	</header>

	{#if selected}
		<div class="reading-key" id={`${componentId}-key`}>
			<span><b>Horizontal:</b> GDP change · <b>Vertical:</b> life-evaluation change</span>
			<span class="line-key"><i></i> Each country <i class="mean-key"></i> Group average</span>
		</div>
		<p class="axis-explanation">Every chart starts at the center: countries moving right became richer, while countries moving up became happier. Thin paths show individual countries; the bold path shows the group’s average trajectory. Hover over a path for its endpoint changes.</p>
		<div class="patterns" role="group" aria-label="Choose a trajectory pattern">
			{#each model.clusters as group (group.id)}
				{@const end = group.centroid.at(-1)}
				<button class="pattern-choice" class:chosen={selected.id === group.id}
					aria-pressed={selected.id === group.id} aria-label={`Explore ${group.label}${home?.id === group.id ? `, including ${country.name}` : ''}`}
					aria-describedby={`${componentId}-key`} onclick={() => (pickedId = group.id)}>
					<span class="choice-title">{group.label}</span>
					<span class="membership">{home?.id === group.id ? 'Your country’s pattern' : '\u00a0'}</span>
					<svg viewBox="0 0 232 154" aria-hidden="true">
						{#each [yDomain[0], 0, yDomain[1]] as tick (tick)}
							<line class="guide" class:zero={tick === 0} x1="39" x2="216" y1={y(tick)} y2={y(tick)} />
							<text class="tick" x="31" y={y(tick)} dy="0.34em" text-anchor="end">{scaleLabel(tick)}</text>
						{/each}
						<line class="guide zero" x1={x(0)} x2={x(0)} y1="11" y2="110" />
						{#each group.members as member (member.country.whrName)}
							<path class="member-path" class:highlighted={hoveredMember?.groupId === group.id && hoveredMember.trajectory.country.whrName === member.country.whrName} d={line(member.points)} />
							<path class="member-hit-area" role="img" aria-label={`${member.country.name} trajectory`} d={line(member.points)} onmouseenter={() => { const point = member.points.at(-1); if (point) hoveredMember = { groupId: group.id, trajectory: member, point }; }} onmouseleave={() => hoveredMember = null}><title>{member.country.name}: GDP {signed(member.points.at(-1)?.gdpChange ?? 0, 1)}; life evaluation {signed(member.points.at(-1)?.happinessChange ?? 0, 2)}.</title></path>
						{/each}
						<path class="average-path" d={line(group.centroid)} />
						<circle class="start-point" cx={x(0)} cy={y(0)} r="3.3" />
						{#if end}<circle class="end-point" cx={x(end.gdpChange)} cy={y(end.happinessChange)} r="3.8" />{/if}
						{#each [xDomain[0], 0, xDomain[1]] as tick (tick)}<text class="tick" x={x(tick)} y="132" text-anchor={tick === xDomain[0] ? 'start' : tick === xDomain[1] ? 'end' : 'middle'}>{scaleLabel(tick)}%</text>{/each}
						<text class="axis-label" x="214" y="12" text-anchor="end">more happiness ↑</text>
						<text class="axis-label" x="214" y="150" text-anchor="end">GDP growth →</text>
					</svg>
					<span class="hover-detail" class:visible={hoveredMember?.groupId === group.id}>
						{#if hoveredMember?.groupId === group.id}<b>{hoveredMember.trajectory.country.name}</b>: GDP {signed(hoveredMember.point.gdpChange, 1)}, life evaluation {signed(hoveredMember.point.happinessChange, 2)}.{/if}
					</span>
					<span class="choice-action">{selected.id === group.id ? 'Exploring this pattern' : 'Explore this pattern'}</span>
				</button>
			{/each}
		</div>

		<div class="group-detail" aria-label={selected.label}>
			<p class="period">Change between survey windows · {period}</p>
			<div class="figures" aria-live="polite" aria-atomic="true">
				<div><strong>{selected.members.length}</strong><span>countries in this group</span></div>
				<div><strong>{signed(selected.medianGdp, 0)}<small>%</small></strong><span>median GDP change</span></div>
				<div><strong>{signed(selected.medianHappiness, 2)}<small> points</small></strong><span>median happiness change</span></div>
			</div>
			<p class="variation">The middle half of countries changed by <b>{signed(selected.happinessIqr[0], 2)} to {signed(selected.happinessIqr[1], 2)}</b> happiness points.</p>
			{#if representatives.length}
				<div class="representatives">
					<div><h3>Meet a representative country</h3><p>{representatives.length === 1 ? 'This is the other member closest' : 'These are the two other members closest'} to this group’s average path.</p></div>
					<div class="compare-actions">{#each representatives as entry (entry.country.whrName)}<button onclick={() => oncompare(entry.country.whrName)} aria-label={`Compare ${country.name} with ${entry.country.name}`}>{entry.country.name}</button>{/each}</div>
				</div>
			{:else}<p class="only-member">There are no other countries in this group to compare.</p>{/if}
		</div>
	{:else}
		<p class="empty">There are not enough complete trajectories to show a pattern yet.</p>
	{/if}

	<div class="next-step"><a href={explorerLink}>Open {selected ? 'this pattern' : country.name} in the full Explorer</a></div>
	<details class="method">
		<summary>How are these patterns found?</summary>
		<p>We group the whole journey, using GDP and happiness at every available survey window, rather than only its endpoints. Each country starts at zero relative to {firstYear ?? 'its first window'}: log GDP ratios and changes in life-evaluation points are scaled by their respective pooled standard deviations. This keeps the units of GDP from dominating the comparison.</p>
		<p>The exploratory k-means model uses four groups and 32 fixed-seed starts, retaining the lowest squared error. Every observed window has equal weight. Group membership stays fixed while you explore. Four groups are a readable summary, not a demonstrated optimal number or a causal explanation.</p>
		<p>{model.groupedCount} countries have both measures in all {model.years.length} windows; {model.excludedCount} incomplete series are unclassified. No missing values are filled in or extrapolated. This complete-case selection can leave some experiences underrepresented. Years mark the end of overlapping three-year happiness survey windows, so adjacent observations are not independent.</p>
		<p>All four small multiples share scales. Thin paths show each member; the bold path uses geometric-mean GDP growth and mean happiness change. Numbers below the charts are median endpoint changes. The middle-half range is an interquartile range of happiness changes, not a confidence interval. A group’s name summarizes its typical change; individual members can move differently.</p>
		<p>Representative buttons select the two other members nearest this group’s centroid across the same scaled GDP and happiness features used for clustering. They are real countries, not invented averages. {selected && home?.id !== selected.id ? `The pattern you are exploring does not include ${country.name}; the Explorer link retains your country as the focus and highlights the chosen group.` : 'The Explorer link retains your country and the chosen pattern for further comparison.'}</p>
	</details>
</section>

<style>
	.pattern-story { container-type: inline-size; color: #15384c; font-family: Arial, Helvetica, sans-serif; }
	.story-heading { max-width: 900px; }
	h2 { margin: 0; font-size: 22px; font-weight: 500; line-height: 1.5; }
	.story-heading > p { margin: 12px 0 0; color: #607887; font-size: 16px; line-height: 1.6; }
	.reading-key { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px 22px; margin: 28px 0 15px; color: #6a7f8c; font-size: 14px; line-height: 1.5; }
	.reading-key b { color: #456476; font-weight: 500; }
	.line-key { display: inline-flex; align-items: center; gap: 8px; }
	.line-key i { display: inline-block; width: 22px; height: 0; border-top: 1px solid #93b6bc; }
	.line-key i.mean-key { border-top: 3px solid #166f75; margin-left: 12px; }
	.patterns { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18px; }
	button, a, summary { -webkit-tap-highlight-color: transparent; }
	button { font: inherit; cursor: pointer; }
	button:focus-visible, a:focus-visible, summary:focus-visible { outline: 3px solid #3b8f9b; outline-offset: 4px; }
	.pattern-choice { display: flex; flex-direction: column; align-items: stretch; text-align: left; color: inherit; padding: 16px 13px 14px; min-width: 0; border: 1px solid #dfe9ee; border-radius: 14px; background: #f8fbfd; transition: border-color 160ms, background 160ms; }
	.pattern-choice:hover { background: #eff7f9; border-color: #9fbfc8; }
	.pattern-choice.chosen { border-color: #178b87; box-shadow: inset 0 0 0 1px #178b87; background: #f0f9f7; }
	.choice-title { min-height: 44px; font-size: 16px; font-weight: 650; line-height: 1.4; }
	.membership { min-height: 22px; margin-top: 4px; font-size: 14px; line-height: 1.5; color: #197e78; }
	svg { display: block; width: 100%; height: auto; margin: 13px 0 15px; overflow: visible; }
	.guide { stroke: #e0eaf0; stroke-width: 1; }
	.guide.zero { stroke: #c7d9df; stroke-dasharray: 3 3; }
	.tick { fill: #768b99; font-size: 12px; }
	.axis-label { fill: #69808f; font-size: 10px; font-weight: 600; }
	.member-path { fill: none; stroke: #568d9d; stroke-width: 1; opacity: .2; }
	.member-path.highlighted { stroke: #d96b5f; stroke-width: 2.5; opacity: .95; }
	.member-hit-area { fill: none; stroke: transparent; stroke-width: 12; pointer-events: stroke; }
	.average-path { fill: none; stroke: #156f76; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }
	.start-point { fill: white; stroke: #156f76; stroke-width: 1.6; }
	.end-point { fill: #156f76; stroke: white; stroke-width: 1; }
	.axis-explanation { max-width: 850px; margin: 0 0 18px; color: #607887; font-size: 15px; line-height: 1.6; }
	.hover-detail { display: block; min-height: 40px; margin: -3px 0 8px; padding: 8px 10px; border-radius: 8px; background: #fff7f3; color: #8a5147; font-size: 12px; line-height: 1.4; opacity: 0; transition: opacity 120ms; }
	.hover-detail.visible { opacity: 1; }
	.choice-action { display: flex; justify-content: space-between; gap: 8px; align-items: center; padding-top: 10px; margin-top: auto; border-top: 1px solid #dfe9ee; font-size: 14px; color: #718694; line-height: 1.4; }
	.chosen .choice-action { color: #14746f; font-weight: 600; }
	.group-detail { margin-top: 27px; padding: 0 2px; }
	.period { color: #6d8291; margin: 0 0 16px; font-size: 14px; line-height: 1.5; }
	.figures { display: grid; grid-template-columns: .8fr 1fr 1.2fr; gap: 18px; }
	.figures > div { display: flex; flex-direction: column; gap: 5px; }
	.figures strong { color: #1b4b61; font-size: clamp(28px, 3vw, 37px); line-height: 1.15; font-weight: 600; font-variant-numeric: tabular-nums; letter-spacing: -.03em; }
	.figures strong small { font-size: 23px; margin-left: 2px; font-weight: 400; }
	.figures span { color: #69808f; font-size: 14px; line-height: 1.5; }
	.variation { margin: 20px 0 0; color: #526e7e; font-size: 16px; line-height: 1.6; }
	.variation b { color: #285b6c; font-weight: 600; white-space: nowrap; }
	.representatives { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 18px 25px; margin-top: 24px; padding-top: 23px; border-top: 1px solid #e1eaf0; }
	h3 { font-size: 18px; line-height: 1.4; margin: 0; font-weight: 600; }
	.representatives p { margin: 6px 0 0; font-size: 16px; line-height: 1.5; color: #6a8191; }
	.compare-actions { display: flex; flex-wrap: wrap; gap: 10px; }
	.compare-actions button { display: inline-flex; align-items: center; gap: 18px; padding: 12px 17px; color: #176f73; font-size: 16px; font-weight: 600; border: 1px solid #bbd7d7; border-radius: 9px; background: white; line-height: 1.4; }
	.compare-actions button:hover { background: #edf8f7; border-color: #5aa6a3; }
	.next-step { margin-top: 25px; }
	.next-step a { color: #236a84; font-size: 16px; text-decoration: underline; text-underline-offset: 5px; line-height: 1.5; }
	.method { margin-top: 25px; padding-top: 20px; border-top: 1px solid #e1eaf0; color: #627b8c; }
	.method summary { font-size: 14px; cursor: pointer; width: fit-content; line-height: 1.5; }
	.method p { font-size: 16px; line-height: 1.65; max-width: 950px; margin: 16px 0 0; }
	.empty, .only-member { font-size: 16px; line-height: 1.6; color: #657e8e; }
	@container (max-width: 960px) { .patterns { grid-template-columns: repeat(2, minmax(0, 1fr)); } .pattern-choice { padding: 18px 20px 15px; } svg { max-height: 195px; } }
	@container (max-width: 540px) { .patterns { grid-template-columns: 1fr; } .pattern-choice { padding: 19px; } .choice-title { min-height: auto; } svg { max-height: 190px; } .reading-key { margin-top: 22px; } .figures { grid-template-columns: 1fr; gap: 20px; } .figures > div { flex-direction: row; gap: 14px; align-items: baseline; } .figures strong { min-width: 95px; } .compare-actions { width: 100%; } .compare-actions button { flex: 1; justify-content: space-between; } }
	@media (prefers-reduced-motion: reduce) { * { transition: none !important; } }
</style>
