<script lang="ts">
	import { explorer } from './state.svelte';
	import type { Country, ExplorerData, Profile } from './types';

	let { data, active = () => true, readOnly = false, introduction }: {
		data: ExplorerData;
		active?: (c: Country) => boolean;
		readOnly?: boolean;
		introduction?: string;
	} = $props();

	// Reuse the site's blue / teal / lime / gold palette. A factor keeps its position and color in every glyph.
	const FACTORS: { key: keyof Profile; label: string; code: string; color: string }[] = [
		{ key: 'c_gdp', label: 'GDP', code: 'G', color: '#2A78D6' },
		{ key: 'c_social', label: 'Social support', code: 'S', color: '#16A18F' },
		{ key: 'c_health', label: 'Healthy life', code: 'H', color: '#7BBF35' },
		{ key: 'c_freedom', label: 'Freedom', code: 'F', color: '#D99A1E' },
		{ key: 'c_trust', label: 'Low corruption', code: 'C', color: '#8A79BD' },
		{ key: 'c_generosity', label: 'Generosity', code: 'Ge', color: '#EB6834' }
	];
	const R = 29;
	const CX = 47;
	const CY = 43;
	const value = (c: Country, key: keyof Profile): number | null => {
		const v = c.avg?.[key];
		return v != null && Number.isFinite(v) ? v : null;
	};
	// These domains deliberately use ALL profiles, so filtering and changing pins cannot rescale a glyph.
	let maxima = $derived(FACTORS.map((f) => Math.max(0, ...data.countries.map((c) => value(c, f.key) ?? 0))));
	let countries = $derived(
		explorer.compared.map((name) => data.countries.find((c) => c.whrName === name)).filter((c): c is Country => !!c)
	);
	let selected = $derived(data.countries.find((c) => c.whrName === explorer.selected));
	let canAdd = $derived(selected && !explorer.compared.includes(selected.whrName));
	const median = (values: (number | null)[]) => {
		const sorted = values.filter((v): v is number => v != null).sort((a, b) => a - b);
		const mid = Math.floor(sorted.length / 2);
		return sorted.length === 0 ? null : sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
	};
	let supportMedian = $derived(median(data.countries.map((c) => value(c, 'c_social'))));
	let freedomMedian = $derived(median(data.countries.map((c) => value(c, 'c_freedom'))));
	let support = $derived(selected ? value(selected, 'c_social') : null);
	let freedom = $derived(selected ? value(selected, 'c_freedom') : null);
	const relative = (v: number, mid: number) => v > mid ? 'above' : v < mid ? 'below' : 'at';
	const xy = (i: number, r: number) => {
		const a = (i * Math.PI) / 3 - Math.PI / 2;
		return { x: CX + Math.cos(a) * r, y: CY + Math.sin(a) * r };
	};
	const ring = (r: number) => FACTORS.map((_, i) => { const p = xy(i, r); return `${p.x},${p.y}`; }).join(' ');
	const radius = (v: number, i: number) => maxima[i] > 0 ? R * Math.max(0, Math.min(1, v / maxima[i])) : 0;
	const format = (v: number | null) => v == null ? 'No data' : v.toFixed(3);
	const description = (c: Country) => `${c.name}. WHR model contributions, 2019–25 average. ` +
		FACTORS.map((f, i) => `${f.label}: ${format(value(c, f.key))}${value(c, f.key) == null ? '' : ' points'}; scale zero to ${maxima[i].toFixed(3)}.`).join(' ');
	// Keep all six values readable without moving or resizing the comparison grid.
	let profile = $state<{country: Country; x: number; y: number} | null>(null);
	function reveal(c: Country, event: Event) {
		const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
		const x = rect.left >= 252 ? rect.left - 248 : Math.min(rect.right + 12, innerWidth - 244);
		profile = {country:c, x:Math.max(6,x), y:Math.max(8,Math.min(rect.top,innerHeight-250))};
		if (!readOnly) explorer.hovered = c.whrName;
	}
	function dismiss() {
		if (!readOnly && profile && explorer.hovered === profile.country.whrName) explorer.hovered = null;
		profile = null;
	}
</script>

<svelte:window onscroll={dismiss} onblur={dismiss} onresize={dismiss} onkeydown={e=>{if(e.key==='Escape') dismiss()}}/>

<section class="factor-panel" class:story={readOnly} class:many={countries.length > 3} aria-label="Compare happiness factor fingerprints">
	<div class="head">
		<div>
			{#if introduction}
				<h3>What sits behind the scores?</h3>
				<p>{introduction}</p>
			{:else}
				<h3>Factor fingerprints</h3>
				<p>What sits behind the scores?</p>
			{/if}
		</div>
		{#if !readOnly}<span class="count" aria-label={`${countries.length} of 6 comparison countries`}>{countries.length}/6</span>{/if}
	</div>

	{#if !readOnly && canAdd && selected}
		<button class="add" disabled={countries.length >= 6} onclick={() => selected && explorer.toggleCompare(selected.whrName)}>
			{countries.length >= 6 ? 'Remove a pin to add ' : '+ Compare '}{selected.name}
		</button>
	{/if}

	{#if countries.length === 0}
		<p class="empty">Select a country, then add it to compare its six factors here.</p>
	{:else}
		<div class="glyph-grid">
			{#each countries as c (c.whrName)}
				<div class="glyph-card" class:linked={explorer.hovered===c.whrName} class:selected={explorer.selected === c.whrName} class:outside={!active(c)}>
					<svelte:element this={readOnly ? 'div' : 'button'}
						class="country"
						role={readOnly ? 'group' : 'button'}
						tabindex={readOnly ? undefined : 0}
						class:read-only={readOnly}
						aria-label={readOnly ? undefined : `Focus ${c.name}${active(c) ? '' : ' (outside current filters)'}`}
						aria-pressed={readOnly ? undefined : explorer.selected === c.whrName}
						onclick={() => {if(!readOnly) explorer.selected = c.whrName;}}
						onmouseenter={(e:Event)=>reveal(c,e)} onmouseleave={dismiss}
						onfocus={(e:Event)=>reveal(c,e)} onblur={dismiss}
					>
						<svg viewBox="0 0 94 86" role="img" aria-label={description(c)}>
							<polygon points={ring(R)} class="outer-ring" />
							<polygon points={ring(R / 2)} class="inner-ring" />
							{#each FACTORS as f, i (f.key)}
								{@const v = value(c, f.key)}
								{@const end = xy(i, R)}
								{@const label = xy(i, R + 10)}
								<line x1={CX} y1={CY} x2={end.x} y2={end.y} stroke={f.color} stroke-opacity="0.18" stroke-width="4.5" stroke-linecap="round" />
								{#if v != null}
									{@const tip = xy(i, radius(v, i))}
									<line x1={CX} y1={CY} x2={tip.x} y2={tip.y} stroke={f.color} stroke-width="4.5" stroke-linecap="round" />
									<circle cx={tip.x} cy={tip.y} r="2.8" fill={f.color} stroke="white" stroke-width="0.8" />
								{:else}
									<path d={`M${end.x - 2.5},${end.y - 2.5}l5,5m-5,0l5,-5`} stroke="#64748B" stroke-width="1.5" />
								{/if}
								<text x={label.x} y={label.y} dy="0.34em" text-anchor="middle" fill={f.color}>{f.code}</text>
							{/each}
							<circle cx={CX} cy={CY} r="2.2" fill="white" />
						</svg>
						<span class="country-name">{c.name}</span>
						{#if !active(c)}<span class="country-caption">Outside filters</span>{/if}
					</svelte:element>
					{#if !readOnly}<button class="remove" aria-label={`Remove ${c.name} from comparison`} title={`Remove ${c.name}`} onclick={() => { dismiss(); explorer.toggleCompare(c.whrName); }}>×</button>{/if}
				</div>
			{/each}
		</div>
	{/if}

	<div class="legend" aria-label="Factor colors and positions">
		{#each FACTORS as f (f.key)}
			<span><b style:color={f.color}>{f.code}</b>{f.label}</span>
		{/each}
	</div>
	<p class="note">{#if !introduction}WHR model contributions · 2019–25 averages.<br />{/if}Longer spoke = larger contribution for that factor.</p>
	{#if selected && support != null && freedom != null && supportMedian != null && freedomMedian != null}
		<p class="interpretation" aria-live="polite">
			<b>{selected.name} vs. the median country</b>
			<span>Social support contribution is <strong>{relative(support, supportMedian)}</strong> the median; freedom is <strong>{relative(freedom, freedomMedian)}</strong>.</span>
		</p>
	{/if}
	<details>
		<summary>How to read · exact values</summary>
		<p class="method">Each spoke runs from zero at the center to that factor’s maximum across all country profiles at the outer ring; the inner ring is 50%. Scales stay fixed when you filter or change countries. Compare the same spoke across countries, not different spokes within a country. × means missing.</p>
		<p class="method">These are model contributions in life-evaluation points, not direct survey responses or causal effects. They exclude the model’s residual and do not add up to the full score. Profiles use fixed 2019–25 averages, independent of the time slider.</p>
		<!-- svelte-ignore a11y_no_noninteractive_tabindex (Keyboard users need to focus this horizontal scroll region.) -->
		<div class="table-wrap" role="region" aria-label="Exact factor contribution values" tabindex="0">
			<table>
				<caption>Contribution points (3 decimals)</caption>
				<thead><tr><th scope="col">Factor / outer ring</th>{#each countries as c (c.whrName)}<th scope="col">{c.name}</th>{/each}</tr></thead>
				<tbody>
					{#each FACTORS as f, i (f.key)}
						<tr><th scope="row">{f.label}<small>0–{maxima[i].toFixed(3)}</small></th>{#each countries as c (c.whrName)}<td>{format(value(c, f.key))}</td>{/each}</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</details>
	{#if profile && countries.includes(profile.country)}
		<div class="profile-tip" role="tooltip" style:left={profile.x+'px'} style:top={profile.y+'px'}>
			<strong>{profile.country.name}</strong>
			<small>Contribution points · 2019–25</small>
			{#each FACTORS as f}
				<div><span style:border-color={f.color}>{f.label}</span><b>{format(value(profile.country,f.key))}</b></div>
			{/each}
		</div>
	{/if}
</section>

<style>
	.country.read-only { cursor: default; }
	.factor-panel { min-width: 0; color: #0F172A; font-family: Arial, Helvetica, sans-serif; }
	.head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 10px; }
	h3 { margin: 0; color: #0B1B3F; font-size: 18px; line-height: 1.3; letter-spacing: -0.2px; }
	.head p { margin: 3px 0 0; color: #64748B; font-size: 13px; line-height: 1.4; }
	.count { border: 1px solid #E2E8F0; border-radius: 8px; background: #F8FAFC; color: #64748B; padding: 5px 7px; font-size: 12px; font-variant-numeric: tabular-nums; }
	button { font: inherit; cursor: pointer; }
	button:focus-visible, summary:focus-visible, .table-wrap:focus-visible { outline: 2px solid #2A78D6; outline-offset: 3px; }
	.add { width: 100%; padding: 9px 11px; margin: 0 0 10px; color: #167967; background: #F0FBF7; border: 1px solid #CBE9DE; border-radius: 8px; text-align: left; font-size: 13px; font-weight: 700; }
	.add:hover { background: #E4F6EF; }
	.add:disabled { color: #64748B; background: #F8FAFC; border-color: #E2E8F0; cursor: default; font-weight: 400; }
	.empty { color: #64748B; font-size: 14px; line-height: 1.5; }
	.glyph-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 9px; }
	.glyph-card { position: relative; min-width: 0; border: 1px solid #E5EBF2; border-radius: 11px; background: #FAFCFE; transition: border-color 120ms, background 120ms; }
	.glyph-card.selected { border-color: #2A78D6; background: #F1F7FF; box-shadow: inset 0 0 0 1px #2A78D61C; }
	.glyph-card:hover { border-color: #9EB5C9; }
	.country { display: block; width: 100%; padding: 11px 5px 8px; border: 0; border-radius: inherit; background: transparent; color: inherit; text-align: center; }
	svg { display: block; width: 100%; max-width: 130px; height: auto; margin: 0 auto; overflow: visible; }
	svg text { font-size: 10px; font-weight: 700; }
	.outer-ring { fill: #FFFFFF70; stroke: #DCE5ED; stroke-width: 0.7; }
	.inner-ring { fill: none; stroke: #E2E8F0; stroke-width: 0.7; stroke-dasharray: 2 2; }
	.country-caption { display: block; color: #9B6A31; font-size: 12px; line-height: 17px; }
	.outside svg { opacity: 0.45; }
	.remove { position: absolute; right: 0; top: 0; padding: 0; width: 22px; height: 26px; border: 0; border-radius: 5px; color: #94A3B8; background: transparent; font-size: 19px; line-height: 22px; }
	.remove:hover { color: #B14549; background: #FCEEEF; }
	.legend { display: grid; grid-template-columns: 1fr 1fr; gap: 7px 8px; margin-top: 13px; }
	.legend span { display: flex; align-items: center; gap: 6px; color: #475569; font-size: 13px; line-height: 1.4; }
	.legend b { display: inline-grid; flex-shrink: 0; place-items: center; width: 20px; height: 20px; background: #F4F7FA; border-radius: 4px; font-size: 12px; }
	.note { margin: 12px 0 0; color: #64748B; font-size: 12px; line-height: 1.55; }
	.interpretation { display: flex; flex-direction: column; gap: 5px; margin: 12px 0 0; padding: 11px 12px; background: #F0F8F6; border-left: 3px solid #16A18F; border-radius: 0 7px 7px 0; color: #526B68; font-size: 13px; line-height: 1.5; }
	.interpretation b { color: #1D6155; font-size: 13px; }
	.interpretation strong { color: #1D6155; }
	details { margin-top: 11px; padding-top: 10px; border-top: 1px solid #E7EDF3; }
	summary { cursor: pointer; color: #526981; font-size: 13px; line-height: 1.5; }
	.method { color: #64748B; font-size: 14px; line-height: 1.55; margin: 10px 0; }
	.table-wrap { max-width: 100%; overflow-x: auto; border: 1px solid #E2E8F0; border-radius: 7px; }
	table { width: 100%; border-collapse: collapse; font-size: 13px; text-align: right; font-variant-numeric: tabular-nums; }
	caption { padding: 9px; text-align: left; color: #64748B; font-size: 12px; }
	th, td { padding: 8px; border-top: 1px solid #E9EEF3; white-space: nowrap; }
	th { font-weight: 600; }
	th:first-child { text-align: left; }
	thead { background: #F5F8FB; color: #475569; }
	small { display: block; color: #64748B; font-size: 12px; font-weight: 400; }

	@media (max-width: 900px) { .glyph-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } .country svg { max-height: 150px; } }
	.country-name {display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin:5px 0 0;font-weight:700;font-size:12px;line-height:16px}
	.country:not(.read-only) svg {max-width:90px}
	.profile-tip {position:fixed;pointer-events:none;z-index:101;width:234px;box-sizing:border-box;padding:12px 15px;border:1px solid #ccdedf;border-radius:12px;background:white;color:#15364a;font:13px/1.4 Arial;box-shadow:0 10px 26px #18354b22}
	.profile-tip strong {font-size:15px}
	.profile-tip small {margin:2px 0 10px}
	.profile-tip div {display:flex;justify-content:space-between;margin:4px 0;font-variant-numeric:tabular-nums}
	.profile-tip div span {padding-left:8px;border-left:3px solid}
	@media(min-width:901px) and (max-height:850px) {
		.many .country {padding:8px 4px 5px}
		.many .country svg {max-height:74px}
		.many .legend {gap:4px 8px;margin-top:9px}
		.many .note {margin-top:6px}
		.many details {margin-top:6px;padding-top:6px}
	}
	.glyph-card.linked {background:#e6f5f0;border-color:#09857e}

	.story .head h3 {font:normal clamp(25px,2.5vw,34px)/1.12 Georgia,serif;color:#163849;letter-spacing:-.03em}
	.story .head p {max-width:48ch;margin-top:14px;font-size:15px;line-height:1.6;color:#486774}
	.story .glyph-grid {grid-template-columns:repeat(2,minmax(0,1fr))}
	.story .glyph-card:only-child {grid-column:1/-1}
	.story .country-name {font-size:14px}
	.story .interpretation {font-size:14px}
	@media(min-width:640px) {
		.story {
			display:grid;grid-template-columns:minmax(0,1fr) minmax(306px,1.1fr);
			grid-template-areas:"intro glyphs" "insight glyphs" "insight legend" "insight scale" "method method";
			align-items:start;gap:2px clamp(22px,5vw,65px);
		}
		.story .head {grid-area:intro}
		.story .interpretation {grid-area:insight}
		.story .glyph-grid {grid-area:glyphs}
		.story .legend {grid-area:legend}
		.story .note {grid-area:scale}
		.story details {grid-area:method;min-width:0}
	}
</style>
