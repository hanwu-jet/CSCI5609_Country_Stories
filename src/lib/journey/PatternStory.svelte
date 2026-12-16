<script lang="ts">
	import * as d3 from 'd3';
	import { resolve } from '$app/paths';
	import type { Country, ExplorerData } from '../explorer/types';
	import { signed, windowLabel } from '../explorer/util';
	import { buildTrajectoryModel, nearestTrajectory, packOutcomes, type TrajectoryCluster, type TrajectoryPoint } from '../explorer/trajectories';

	let { data, country, oncompare, showPaths = $bindable(false) }: {
		showPaths?: boolean;
		data: ExplorerData;
		country: Country;
		oncompare: (whrName: string) => void;
	} = $props();
	const componentId = $props.id();
	let model = $derived(buildTrajectoryModel(data));
	let home = $derived(model.clusters.find((group) => group.id === model.membership.get(country.whrName)) ?? null);
	let pickedId = $state<string | null>(null);
	let selected = $derived(model.clusters.find((group) => group.id === pickedId) ?? home ?? model.clusters[0] ?? null);
	let selectedCountryTrajectory = $derived(selected?.members.find(t => t.country.whrName === country.whrName) ?? null);
	let firstYear = $derived(model.years[0]);
	let lastYear = $derived(model.years.at(-1));
	let period = $derived(firstYear != null && lastYear != null ? `${windowLabel(firstYear)} → ${windowLabel(lastYear)}` : 'Available survey windows');

	// Start with the new country's own group; choosing another card changes only this component.
	$effect(() => {
		clear();
		inspectName = null;
		pickedId = model.membership.get(country.whrName) ?? model.clusters[0]?.id ?? null;
	});

	let complete = $derived(model.trajectories.filter((trajectory) => trajectory.complete));
	let points = $derived(complete.flatMap((trajectory) => trajectory.points.filter((point): point is TrajectoryPoint => point !== null)));
	let inspectName = $state<string | null>(null);
	let hoveredName = $state<string | null>(null);
	let hoverIndex = $state<number | null>(null);
	let tip = $state<{ x:number; y:number; title:string; detail:string } | null>(null);
	let panelWidth = $state(440);
	let member = $derived(selected?.members.find(t => t.country.whrName === (hoveredName ?? inspectName ?? country.whrName)) ??
		selected?.members.find(t => t.country.whrName === representatives[0]?.country.whrName) ?? selected?.members[0]);
	let happier = $derived(selected?.members.filter(t => t.points.at(-1)!.happinessChange > 0).length ?? 0);
	let gainGroups = $derived(model.clusters.filter(g => g.medianHappiness > 0).length);
	let growthGroups = $derived(model.clusters.filter(g => g.medianGdp > 0).length);
	// Explain a feature of the selected path, including intermediate windows.
	const groupStory = $derived.by(() => {
		if (!selected) return '';
		const afterStart = selected.windows.slice(1);
		const trough = d3.least(afterStart, d => d.change);
		const strongest = model.clusters.every(g => g.medianGdp <= selected!.medianGdp &&
			g.medianHappiness <= selected!.medianHappiness);
		if (strongest && selected.medianHappiness > 0 && selected.medianGdp > 0) {
			return 'This group had the largest median gains in both measures. ' +
				(happier === selected.members.length ? 'Every country ended with a higher happiness score.' : '');
		}
		if (afterStart.every(p => p.change < 0 && p.growth > 0)) {
			return 'In every later window the median GDP change was positive, while the median happiness change stayed negative.';
		}
		if (trough && trough.change < selected.medianHappiness && selected.medianHappiness < 0) {
			return `The median happiness change reached a low of ${signed(trough.change)} points in ${windowLabel(trough.year)}. It recovered to ${signed(selected.medianHappiness)} by ${windowLabel(selected.windows.at(-1)!.year)}.`;
		}
		const faster = model.clusters.find(g => g.medianGdp > selected!.medianGdp && g.medianHappiness < 0);
		if (faster && selected.medianHappiness > 0) {
			return `Happiness rose here even though median GDP growth was lower than in a group where happiness fell (${selected.medianGdp.toFixed(1)}% vs. ${faster.medianGdp.toFixed(1)}%).`;
		}
		return `The group’s median happiness change was positive in ${afterStart.filter(p => p.change > 0).length} of ${afterStart.length} later windows.`;
	});
	let xDomain = $derived([
		Math.floor(Math.min(-20, d3.min(points, (point) => point.gdpChange) ?? 0) / 20) * 20,
		Math.ceil(Math.max(20, d3.max(points, (point) => point.gdpChange) ?? 0) / 20) * 20
	]);
	let yDomain = $derived([
		Math.floor(Math.min(-0.5, d3.min(points, (point) => point.happinessChange) ?? 0) * 2) / 2,
		Math.ceil(Math.max(0.5, d3.max(points, (point) => point.happinessChange) ?? 0) * 2) / 2
	]);
	// Keep both domains fixed when switching between patterns.
	let x = $derived(d3.scaleLinear().domain(xDomain).range([65, 620]));
	let y = $derived(d3.scaleLinear().domain(yDomain).range([300, 30]));
	const line = (values: (TrajectoryPoint | null)[]) => d3.line<TrajectoryPoint | null>()
		.defined((point) => point !== null)
		.x((point) => x(point!.gdpChange)).y((point) => y(point!.happinessChange))(withGaps(values.filter((p): p is TrajectoryPoint => p !== null)));
	const scaleLabel = (value: number) => `${value > 0 ? '+' : ''}${value}`;

	const yearRange = $derived([firstYear, lastYear ?? firstYear]);
	const miniX = $derived(d3.scaleLinear().domain(yearRange).range([4,116]));
	const windows = $derived(model.clusters.flatMap(c => c.windows));
	function domain(values:number[]) {
		return [Math.min(0, ...values), Math.max(.01, ...values)];
	}
	const growthY = $derived(d3.scaleLinear().domain(domain(windows.map(p=>p.growth))).range([34,4]));
	const changeY = $derived(d3.scaleLinear().domain(domain(windows.map(p=>p.change))).range([34,4]));
	const timeX = $derived(d3.scaleLinear().domain(yearRange).range([38, panelWidth - 22]));
	const detailY = $derived(d3.scaleLinear().domain(domain(selected?.members.flatMap(t=>t.points.map(p=>p!.happinessChange)) ?? [])).nice(4).range([143,15]));
	const endX = $derived(d3.scaleLinear().domain(domain(complete.map(t=>t.points.at(-1)!.happinessChange))).nice(5).range([20,panelWidth - 20]));
	const endPositions = $derived(selected?.members.map(t=>endX(t.points.at(-1)!.happinessChange)) ?? []);
	const packed = $derived(packOutcomes(endPositions,82));

	// A missing survey window breaks paths and bands in exactly the same place.
	type Sample = { year:number; growth:number; change:number; lower:number; upper:number };
	function withGaps<T extends {year:number}>(rows:T[]) {
		return rows.flatMap((r,i): (T|null)[] => i && r.year>rows[i-1].year+1 ? [null,r] : [r]);
	}
	function mini(rows:Sample[], key:'growth'|'change') {
		const y = key === 'growth' ? growthY : changeY;
		return d3.line<Sample|null>().defined(Boolean).x(p=>miniX(p!.year)).y(p=>y(p![key]))(withGaps(rows));
	}
	const detailRows = $derived(withGaps(selected?.windows ?? []));
	const band = $derived(d3.area<Sample|null>().defined(Boolean).x(p=>timeX(p!.year))
		.y0(p=>detailY(p!.lower)).y1(p=>detailY(p!.upper))(detailRows));
	const middle = $derived(d3.line<Sample|null>().defined(Boolean).x(p=>timeX(p!.year))
		.y(p=>detailY(p!.change))(detailRows));
	const trace = $derived(d3.line<TrajectoryPoint|null>().defined(Boolean).x(p=>timeX(p!.year))
		.y(p=>detailY(p!.happinessChange))(withGaps(member?.points.filter((p): p is TrajectoryPoint=>!!p) ?? [])));
	function showTip(e:PointerEvent,title:string,detail:string) {
		tip = {x:Math.max(6,e.clientX + 265 > innerWidth ? e.clientX-260 : e.clientX+14),
			y:e.clientY < 114 ? e.clientY+16 : e.clientY-108,title,detail};
	}
	function clear() { hoverIndex=null; hoveredName=null; tip=null; }
	function pinGroup(id: string) {
		if (selected?.id !== id) inspectName = null;
		pickedId = id;
		clear();
	}
	function inspectPath(e: PointerEvent, group: TrajectoryCluster, pin = false) {
		const trajectory = nearestTrajectory(group.members, x, y, d3.pointer(e, e.currentTarget), 9);
		const end = trajectory?.points.at(-1);
		if (!trajectory || !end) { clear(); return; }
		hoveredName = trajectory.country.whrName;
		if (pin) inspectName = hoveredName;
		showTip(e, trajectory.country.name, `GDP ${signed(end.gdpChange, 1)}% · Happiness ${signed(end.happinessChange)} pts`);
	}
	function inspectLine(e: PointerEvent, group: typeof selected, compact=false) {
		if (!group) return;
		const [pointerX] = d3.pointer(e, e.currentTarget);
		const i = d3.bisectCenter(model.years, (compact ? miniX : timeX).invert(pointerX));
		const p = group.windows[i];
		hoverIndex = i;
		showTip(e, windowLabel(p.year), compact
			? `Median GDP ${signed(p.growth,1)}% · Happiness ${signed(p.change)} pts`
			: `${member?.country.name} ${signed(member!.points[i]!.happinessChange)} pts · Median ${signed(p.change)} pts`);
	}
	function inspectDot(e: PointerEvent, pin = false) {
		const [x,y] = d3.pointer(e,e.currentTarget);
		const distances=endPositions.map((px,i)=>Math.hypot(px-x,64+packed.offsets[i]-y));
		const i=d3.minIndex(distances);
		if (i<0 || distances[i]>12) {clear();return;}
		const t=selected!.members[i], end=t.points.at(-1)!;
		hoveredName=t.country.whrName;
		if (pin) inspectName=hoveredName;
		showTip(e,t.country.name,`GDP ${signed(end.gdpChange,1)}% · Happiness ${signed(end.happinessChange)} pts`);
	}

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

<svelte:window onscroll={clear} onblur={clear} />
<section class="pattern-story" aria-labelledby={`${componentId}-heading`}>
	<header class="story-heading">
		<h2 id={`${componentId}-heading`}>Median GDP per person rose in {growthGroups} of {model.clusters.length} groups. Median happiness rose in {gainGroups}.</h2>
		<p>{#if home}{country.name} belongs to “{home.label}”. Which countries went against their group’s trend?
			{:else}{country.name} remains unclassified because at least one window lacks GDP or happiness. Explore the {model.groupedCount} complete histories below.{/if}</p>
	</header>

	{#if selected && member}
		<div class="linked-patterns" class:with-paths={showPaths}>
			<div class="patterns" role="group" aria-label="Choose a trajectory pattern">
				<div class="pattern-toolbar">
					<div class="pattern-tabs" role="group" aria-label="Pattern display">
						<button aria-pressed={!showPaths} onclick={() => {clear();showPaths=false}}>Group trends</button>
						<button aria-pressed={showPaths} onclick={() => {clear();showPaths=true}}>Country paths</button>
					</div>
					<p class="period">{showPaths ? '' : 'Medians · '}{period}</p>
				</div>
				{#if showPaths}
					{@const end = selected.centroid.at(-1)}
					{@const last = member.points.at(-1)!}
					{@const isFocus = member.country.whrName === selectedCountryTrajectory?.country.whrName}
					<div class="path-grid" role="group" aria-label="Group trajectories">
						{#each model.clusters as group (group.id)}
							<button class="path-choice" class:chosen={selected.id === group.id}
								aria-pressed={selected.id === group.id}
								aria-label={`Explore ${group.label}, ${group.members.length} country paths${home?.id === group.id ? `, including ${country.name}` : ''}`}
								onclick={() => pinGroup(group.id)}>
								<span>{group.label}</span>
								<small>{group.members.length} countries{#if home?.id === group.id} · {country.name}’s group{/if}</small>
							</button>
						{/each}
					</div>
					<div class="active-pattern">
						<svg viewBox="0 0 660 360" role="img" aria-label={`${selected.label} trajectory pattern for ${selected.members.length} countries`}
							aria-describedby={`${componentId}-path-key`}
							onpointermove={e=>inspectPath(e,selected)} onpointerup={e=>inspectPath(e,selected,true)} onpointerleave={clear}>
							<desc>Change in GDP per person and happiness from {period}. The thick teal path shows the group average.</desc>
							{#each [yDomain[0], 0, yDomain[1]] as tick (tick)}
								<line class="guide" class:zero={tick === 0} x1="65" x2="620" y1={y(tick)} y2={y(tick)} />
								<text class="tick" x="53" y={y(tick)} dy="0.34em" text-anchor="end">{scaleLabel(tick)}</text>
							{/each}
							<line class="guide zero" x1={x(0)} x2={x(0)} y1="30" y2="300" />
							{#each selected.members as trajectory (trajectory.country.whrName)}
								<path class="member-path" d={line(trajectory.points)} />
							{/each}
							<path class="average-path" d={line(selected.centroid)} />
							{#if selectedCountryTrajectory}
								<path class="selected-country" d={line(selectedCountryTrajectory.points)} />
							{/if}
							{#if !isFocus}
								<path class="inspected-path" d={line(member.points)} />
							{/if}
							<circle class="start-point" cx={x(0)} cy={y(0)} r="5.5" />
							{#if end}<circle class="end-point" cx={x(end.gdpChange)} cy={y(end.happinessChange)} r="6.5" />{/if}
							<circle class="country-end" class:home={isFocus} cx={x(last.gdpChange)} cy={y(last.happinessChange)} r="6.5" />
							{#each [xDomain[0], 0, xDomain[1]] as tick (tick)}
								<text class="tick" x={x(tick)} y="325" text-anchor="middle">{scaleLabel(tick)}%</text>
							{/each}
							<text class="axis-label" x="65" y="20">Happiness change (pts) ↑</text>
							<text class="axis-label" x="620" y="352" text-anchor="end">GDP per person growth →</text>
						</svg>
						<div class="path-key" id={`${componentId}-path-key`}>
							<span class="average-key">Group average</span>
							{#if selectedCountryTrajectory}<span class="home-key">{country.name}</span>{/if}
							{#if !isFocus}<span class="preview-key">{member.country.name}</span>{/if}
							<span>Other countries</span>
						</div>
						<p class="axis-explanation">All paths start at zero. Moving right means higher GDP per person, and moving up means greater happiness. Hover to preview a country or click to keep it.</p>
					</div>
				{:else}
					<div class="headers"><span>Pattern</span><span>GDP per person</span><span>Happiness</span></div>
					{#each model.clusters as group (group.id)}
						<button class="pattern-choice" class:chosen={selected.id === group.id}
							aria-pressed={selected.id === group.id} aria-label={`Explore ${group.label}, ${group.members.length} countries. GDP ${signed(group.medianGdp,1)}%, happiness ${signed(group.medianHappiness)} points`}
							onclick={() => pinGroup(group.id)}>
							<span class="choice-title">{group.label}
								<small>{group.members.length} countries{#if home?.id === group.id}<span> · Your country’s pattern</span>{/if}</small>
							</span>
							{#each ['growth','change'] as key}
								{@const metric = key === 'growth' ? 'growth' : 'change'}
								{@const y = metric === 'growth' ? growthY : changeY}
								<span class="metric">
									{metric === 'growth' ? signed(group.medianGdp,1) + '%' : signed(group.medianHappiness) + ' pts'}
									<svg viewBox="0 0 120 38" preserveAspectRatio="none" aria-hidden="true"
										onpointermove={e=>inspectLine(e,group,true)} onpointerleave={clear}>
										<line class="zero" x1="4" x2="116" y1={y(0)} y2={y(0)} />
										<path class="median" d={mini(group.windows,metric)} />
										{#if hoverIndex !== null}
											{@const point = group.windows[hoverIndex]}
											<line class="hair" x1={miniX(point.year)} x2={miniX(point.year)} y1="1" y2="37"/>
											<circle cx={miniX(point.year)} cy={y(point[metric])} r="3.6"/>
										{:else}
											<circle cx="116" cy={y(group.windows.at(-1)![metric])} r="3"/>
										{/if}
									</svg>
								</span>
							{/each}
						</button>
					{/each}
					<p class="group-story">{groupStory}</p>
				{/if}
			</div>
			<div class="group-detail" bind:clientWidth={panelWidth}>
				<div class="detail-header"><b>Happiness change (pts)</b>
					<select aria-label="Inspect a country in this pattern" value={member.country.whrName} onchange={e=>{clear();inspectName=e.currentTarget.value}}>
						{#each selected.members as t}<option value={t.country.whrName}>{t.country.name}</option>{/each}
					</select>
				</div>
				<svg class="distribution" width={panelWidth} height="128" role="img" aria-label={`Final happiness changes of ${selected.members.length} countries in ${selected.label}`}
					onpointermove={e=>inspectDot(e)} onpointerup={e=>inspectDot(e,true)} onpointerleave={clear}>
					<line class="zero" x1={endX(0)} x2={endX(0)} y1="22" y2="107"/>
					<line class="hair" x1={endX(selected.medianHappiness)} x2={endX(selected.medianHappiness)} y1="22" y2="107"/>
					<text class="stat" x={Math.max(64,Math.min(panelWidth-64,endX(selected.medianHappiness)))} y="14" text-anchor="middle">Median {signed(selected.medianHappiness)}</text>
					{#each selected.members as t,i}
						<circle class:focus={t.country.whrName===member.country.whrName} cx={endPositions[i]} cy={64+packed.offsets[i]} r={packed.radius}/>
					{/each}
					{#each endX.ticks(5) as v}<text x={endX(v)} y="123" text-anchor="middle">{v>0?'+':''}{v}</text>{/each}
				</svg>
				<p class="hint">One dot per country. Hover to preview or click to keep its history.</p>
				<div class="legend"><b>{member.country.name}</b><span>Group median</span><span>Middle 50%</span></div>
				<svg class="history" width={panelWidth} height="168" role="img" aria-label={`${member.country.name} versus the group median. Happiness change since ${windowLabel(firstYear)}.`}
					onpointermove={e=>inspectLine(e,selected)} onpointerleave={clear}>
					{#each detailY.ticks(4) as v}
						<line class="grid" x1="38" x2={panelWidth-22} y1={detailY(v)} y2={detailY(v)}/>
						<text x="32" y={detailY(v)+4} text-anchor="end">{v>0?'+':''}{v}</text>
					{/each}
					{#each model.years.filter((_,i)=>[0,6,model.years.length-1].includes(i)) as yr}
						<text x={timeX(yr)} y="164" text-anchor="middle">{yr}</text>
					{/each}
					<path class="band" d={band}/>
					<path class="median dashed" d={middle}/>
					<path class="median" d={trace}/>
					{#if hoverIndex !== null}
						{@const p=member.points[hoverIndex]!}
						<line class="hair" x1={timeX(p.year)} x2={timeX(p.year)} y1="12" y2="146" />
						<circle cx={timeX(p.year)} cy={detailY(p.happinessChange)} r="5"/>
					{/if}
				</svg>
			</div>
		</div>
		{@const end = member.points.at(-1)!}
		<p class="takeaway" aria-live="polite"><b>{member.country.name}</b> changed by <b>{signed(end.happinessChange)} happiness points</b> compared with a group median of {signed(selected.medianHappiness)}. {#if showPaths}The median GDP change across these {selected.members.length} countries was {signed(selected.medianGdp, 1)}%.{:else if happier !== selected.members.length}{happier} of {selected.members.length} countries in this group became happier.{/if}</p>
		<p class="variation">The middle half changed by <b>{signed(selected.happinessIqr[0])} to {signed(selected.happinessIqr[1])}</b> points. The years mark the ends of survey windows. No window ends in 2013.</p>
		{#if tip}
			<div role="tooltip" class="pattern-tip" style:left={tip.x+'px'} style:top={tip.y+'px'}><b>{tip.title}</b>{tip.detail}</div>
		{/if}
			{#if representatives.length}
				<div class="representatives">
					<div><h3>Meet a representative country</h3><p>{representatives.length === 1 ? 'This is the other member closest' : 'These are the two other members closest'} to this group’s average path.</p></div>
					<div class="compare-actions">{#each representatives as entry (entry.country.whrName)}<button onclick={() => oncompare(entry.country.whrName)} aria-label={`Compare ${country.name} with ${entry.country.name}`}>{entry.country.name}</button>{/each}</div>
				</div>
			{:else}<p class="only-member">There are no other countries in this group to compare.</p>{/if}
	{:else}
		<p class="empty">There are not enough complete trajectories to show a pattern yet.</p>
	{/if}

	<div class="next-step"><a href={explorerLink}>Open {selected ? 'this pattern' : country.name} in the full Explorer</a></div>
	<details class="method">
		<summary>How are these patterns found?</summary>
		<p>We group the whole journey, using GDP and happiness at every available survey window, rather than only its endpoints. Each country starts at zero relative to {firstYear ?? 'its first window'}: log GDP ratios and changes in life-evaluation points are scaled by their respective pooled standard deviations. This keeps the units of GDP from dominating the comparison.</p>
		<p>The exploratory k-means model uses four groups and 32 fixed-seed starts, retaining the lowest squared error. Every observed window has equal weight. Group membership stays fixed while you explore. Four groups are a readable summary, not a demonstrated optimal number or a causal explanation.</p>
		<p>{model.groupedCount} countries have both measures in all {model.years.length} windows; {model.excludedCount} incomplete series are unclassified. No missing values are filled in or extrapolated. This complete-case selection can leave some experiences underrepresented. Years mark the end of overlapping three-year happiness survey windows, so adjacent observations are not independent.</p>
		<p>Country paths uses the same axis scales for all four groups. Each path starts at zero change. The group average uses geometric mean GDP growth and arithmetic mean happiness change. Hover values compare the first and last windows.</p>
		<p>The two columns in Group trends show median changes at each window. Dashed lines in the small charts mark zero change. Each column uses the same scale for all four groups. The dots show final happiness change, with vertical spacing used only to separate dots. The band covers the middle half of each group at each date. It describes variation among countries, not uncertainty in the median.</p>
		<p>Representative buttons select the two other members nearest this group’s centroid across the same scaled GDP and happiness features used for clustering. They are real countries, not invented averages. {selected && home?.id !== selected.id ? `The pattern you are exploring does not include ${country.name}; the Explorer link retains your country as the focus and highlights the chosen group.` : 'The Explorer link retains your country and the chosen pattern for further comparison.'}</p>
	</details>
</section>

<style>
	.pattern-story {container-type:inline-size;color:#163849;font:15px/1.45 Arial,sans-serif}
	.story-heading {text-align:center;margin-bottom:18px}
	h2 {font:500 clamp(17px,1.55vw,21px)/1.4 Arial;margin:0}
	.story-heading p,.variation {color:#506c7a;margin:6px 0 0;font-size:14px}
	.linked-patterns {display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:40px;padding:20px 24px;background:white;border-radius:18px 18px 0 0}
	.patterns,.group-detail {min-width:0}
	.pattern-toolbar {display:flex;align-items:center;justify-content:space-between;gap:6px 10px;flex-wrap:wrap;margin-bottom:8px}
	.period {font-size:13px;margin:0;color:#486774;font-variant-numeric:tabular-nums}
	.pattern-tabs {display:inline-flex;gap:2px;padding:3px;background:#eef4f4;border-radius:8px}
	.pattern-tabs button {font:bold 13px Arial;color:#496572;border:0;background:transparent;padding:7px 10px;border-radius:6px}
	.pattern-tabs button:hover {color:#046662}
	.pattern-tabs button[aria-pressed="true"] {background:white;color:#046662;box-shadow:0 1px 4px #153c4719}
	.path-grid {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}
	.path-choice {text-align:left;min-width:0;border:1px solid #deeaed;border-radius:9px;padding:7px 10px;color:inherit;background:white}
	.path-choice:hover {background:#f4faf9;border-color:#a7c8c7}
	.path-choice.chosen {border-color:#108679;background:#e7f6f3;box-shadow:inset 2px 0 #09857e}
	.path-choice span {display:block;font:bold 13px/1.25 Arial}
	.path-choice small {display:block;font:12px/1.35 Arial;color:#486774;margin-top:2px}
	.active-pattern svg {width:100%;height:auto;max-height:273px;margin:10px 0 4px}
	.active-pattern .guide {stroke:#e0eaf0;stroke-width:1}
	.active-pattern .zero {stroke:#91aeb4;stroke-dasharray:4 4}
	.active-pattern .tick {fill:#526e7b;font-size:16px}
	.axis-label {fill:#476976;font-size:16px;font-weight:600}
	.member-path,.average-path,.selected-country,.inspected-path {fill:none;stroke-linecap:round;stroke-linejoin:round}
	.member-path {stroke:#568d9d;stroke-width:1.5;opacity:.3}
	.average-path {stroke:#156f76;stroke-width:4}
	.selected-country {stroke:#7954bf;stroke-width:4}
	.inspected-path {stroke:#c14e32;stroke-width:3.25}
	.start-point {fill:white;stroke:#156f76;stroke-width:2}
	.end-point,.country-end {stroke:white;stroke-width:1.5}
	.end-point {fill:#156f76}
	.country-end {fill:#c14e32}
	.country-end.home {fill:#7954bf}
	.path-key {display:flex;flex-wrap:wrap;gap:3px 15px;font-size:13px;color:#526e7b;align-items:center}
	.path-key span::before {content:'';display:inline-block;width:16px;border-top:1px solid #91afb7;margin-right:5px;vertical-align:middle}
	.path-key .average-key::before {border-top:3px solid #156f76}
	.path-key .home-key::before {border-top:3px solid #7954bf}
	.path-key .preview-key::before {border-top:3px solid #c14e32}
	.axis-explanation {margin:6px 0 0;color:#4f6c78;font-size:13px;line-height:1.45}
	@container (max-width:960px) {
		.pattern-tabs button{font-size:12px;padding:6px 8px}
		.path-choice {padding-inline:6px}
		.path-choice span {font-size:12px}
	}
	@container (max-width:855px) {
		.linked-patterns.with-paths {grid-template-columns:minmax(0,1fr)}
		.with-paths .group-detail::before {display:none}
	}
	.group-story {font-size:14px;line-height:1.4;color:#21545b;margin:10px 6px 0}
	.headers,.pattern-choice {display:grid;grid-template-columns:minmax(0,1.42fr) repeat(2,minmax(0,1fr));gap:14px;padding:6px 12px;text-align:left}
	.headers {font-size:13px;color:#55727e}
	button,select {font:inherit;cursor:pointer}
	.pattern-choice {border:none;border-top:1px solid #e2ebee;background:white;color:inherit;width:100%;align-items:center;min-height:76px}
	.pattern-choice:hover {background:#f1f7f8}
	.pattern-choice.chosen {background:#e7f6f3;box-shadow:inset 3px 0 #09857e;border-radius:8px}
	.choice-title {font-size:14px;font-weight:600;line-height:1.35}
	.choice-title small {display:block;font-size:12px;color:#55727e;margin-top:3px;font-weight:400}
	.metric {font-size:14px;color:#07736f;font-weight:600;min-width:0}
	.metric svg {height:36px;margin-top:3px;width:100%}
	.hint {color:#56717e;font-size:13px;margin:7px 0 0}
	.group-detail {display:flex;flex-direction:column;justify-content:space-between;position:relative}
	.group-detail::before {content:'';position:absolute;left:-20px;inset-block:0;border-left:1px solid #dfe9ec}
	.detail-header,.legend {display:flex;gap:6px 14px;align-items:center;flex-wrap:wrap}
	.detail-header {justify-content:space-between}
	select {font-size:14px;max-width:100%;color:inherit;border:1px solid #c6dcdf;border-radius:8px;background:white;padding:6px 10px}
	.legend {color:#57717d;font-size:13px;margin-top:14px;border-top:1px solid #e5eded;padding-top:12px}
	.legend b,.stat {color:#066e68;fill:#066e68;font-weight:600}
	.legend span::before {content:'';display:inline-block;width:18px;margin-right:6px;vertical-align:middle;border-top:2px dashed #657887}
	.legend span:last-child::before {border:0;height:10px;background:#dfe9eb}
	svg {display:block;max-width:100%;cursor:crosshair;font:12px Arial;fill:#526c7a;font-variant-numeric:tabular-nums}
	.zero,.hair {stroke:#87a4b1;stroke-dasharray:3 3}
	.hair {stroke:#336b76;stroke-dasharray:none}
	.grid {stroke:#e6eeee}
	.median {stroke:#078079;stroke-linecap:round;stroke-linejoin:round;stroke-width:2.3;fill:none;vector-effect:non-scaling-stroke}
	.dashed {stroke:#637b87;stroke-width:1.6;stroke-dasharray:4 4}
	.band {fill:#dfe9eb}
	circle {fill:#097c75}
	.distribution circle {fill:#6eb7b1}
	.distribution .focus {fill:#a34425;stroke:#77361d;stroke-width:1.5}
	.takeaway {margin:0;background:#d9eeeb;border-radius:0 0 18px 18px;padding:15px 24px;font-size:16px}
	.takeaway b {color:#046662}
	.variation {margin-top:13px}
	.pattern-tip {position:fixed;z-index:48;pointer-events:none;color:white;background:#173e4d;width:min(238px,88vw);box-sizing:border-box;padding:10px 13px;font-size:13px;border-radius:10px;box-shadow:0 6px 18px #13344c1a}
	.pattern-tip b {display:block;margin-bottom:4px}
	:focus-visible {outline:3px solid #208171;outline-offset:3px}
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

	@container (max-width:900px) {
		.linked-patterns{padding:16px;gap:24px}
		.group-detail::before{left:-12px}
		.headers,.pattern-choice{gap:8px;padding-inline:8px}
		.choice-title,.metric{font-size:13px}
		.detail-header{font-size:14px}
	}
	@container (min-width:570px) and (max-width:745px) {
		.linked-patterns{grid-template-columns:1fr 1fr;padding:12px;gap:20px}
		.group-detail::before{left:-10px}
		.headers,.pattern-choice{padding:4px 5px;grid-template-columns:minmax(0,1.45fr) repeat(2,minmax(0,1fr));gap:5px}
		.choice-title,.metric,.headers,.choice-title small,.hint,.legend,.detail-header{font-size:12px}
		.choice-title small span{display:none}
		.period {font-size:12px}
		.pattern-choice{min-height:74px}
		.group-story {font-size:13px;margin-inline:3px}
		.legend {gap:5px 8px;margin-top:5px;padding-top:8px}
		.detail-header {gap:5px}
		select {font-size:12px;padding:4px 6px;max-width:49%}
		.takeaway {padding:10px 13px;font-size:14px}
		.story-heading {margin-bottom:12px}
	}
	@container (max-width:569px) {
		.linked-patterns{grid-template-columns:minmax(0,1fr)}
		.headers,.pattern-choice{padding-inline:5px}
		.group-detail::before{display:none}
		.pattern-choice{min-height:84px}
	}
</style>
