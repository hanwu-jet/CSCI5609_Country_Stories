<script lang="ts">
	import { factors } from './countrySurvey';

	let { scores, compact = false, ariaLabel = 'Your survey glyph' }: {
		scores: number[];
		compact?: boolean;
		ariaLabel?: string;
	} = $props();

	const radius = 106;
	const point = (i: number, r: number) => {
		const angle = (i * 2 * Math.PI) / factors.length - Math.PI / 2;
		return { x: Math.cos(angle) * r, y: Math.sin(angle) * r };
	};
	const pair = ({ x, y }: { x: number; y: number }) => `${x},${y}`;
	const ring = (r: number) => factors.map((_, i) => pair(point(i, r))).join(' ');
	const labelPositions = [[180, 19], [310, 89], [260, 282], [100, 282], [50, 89]];
	const marks = $derived(scores.map((value, i) => point(i, radius * Math.max(0, Math.min(10, value)) / 10)));
	const complete = $derived(marks.length === factors.length);
	const description = $derived(factors.map((f, i) =>
		f.label + ' ' + (scores[i] == null ? 'unanswered' : Number(scores[i].toFixed(1)) + ' out of 10')
	).join(', '));
</script>

<svg class:compact viewBox={compact ? '64 54 232 218' : '0 0 360 326'} role="img" aria-label={ariaLabel + '. ' + description}>
	<title>{ariaLabel}</title>
	<g transform="translate(180 170)">
		<polygon points={ring(radius)} class="boundary" />
		{#each (compact ? [0.5] : [0.25, 0.5, 0.75]) as fraction}
			<polygon points={ring(radius * fraction)} class="grid" />
		{/each}
		{#each factors as factor, i (factor.key)}
			{@const end = point(i, radius)}
			{@const active = i === scores.length}
			<line x1="0" y1="0" x2={end.x} y2={end.y} stroke={active ? factor.color : '#c6d7da'} stroke-dasharray={active ? '4 4' : undefined} />
			{#if !compact}
				<circle cx={end.x} cy={end.y} r={active ? 5 : 3} fill="#fff" stroke={active ? factor.color : '#b7ccd0'} stroke-width={active ? 2 : 1.3} />
			{/if}
		{/each}
		<circle r="2.5" fill="#8faeb3" />

		<!-- Connect only neighbors with answers. A saved zero is a real point at the center. -->
		{#if complete}
			<polygon class="shape" points={marks.map(pair).join(' ')} />
		{/if}
		{#each marks as mark, i (factors[i].key)}
			{#if i > 0}
				<path class="edge" pathLength="1" d={`M${pair(marks[i - 1])}L${pair(mark)}`} />
			{/if}
		{/each}
		{#if complete}
			<path class="edge closing" pathLength="1" d={`M${pair(marks[marks.length - 1])}L${pair(marks[0])}`} />
		{/if}
		{#each marks as mark, i (factors[i].key)}
			<g class="answer" data-factor={factors[i].key}>
				{#if !compact}
					<line x1="0" y1="0" x2={mark.x} y2={mark.y} stroke={factors[i].color} stroke-width="3" stroke-linecap="round" />
					<circle class="pulse" cx={mark.x} cy={mark.y} r="14" fill={factors[i].color} />
				{/if}
				<circle class="point" cx={mark.x} cy={mark.y} r={compact ? 9 : 6} fill={factors[i].color} stroke="#fff" stroke-width="2" />
			</g>
		{/each}
	</g>
	{#if !compact}
		{#each factors as factor, i (factor.key)}
			{@const pending = scores[i] == null}
			{@const [x, y] = labelPositions[i]}
			<g transform={`translate(${x} ${y})`} text-anchor="middle">
				<text class="label" fill={i <= scores.length ? factor.ink : '#637a83'}>{factor.label}</text>
				{#if pending}
					<text y="23" class="blank" fill={i === scores.length ? factor.ink : '#92a9af'}>—</text>
				{:else}
					<text y="25" class="value" fill={factor.ink}>{scores[i]}</text>
				{/if}
			</g>
		{/each}
	{/if}
</svg>

<style>
	svg { display: block; width: 100%; height: auto; overflow: visible; }
	.boundary { fill: #ffffffa8; stroke: #c5d8dc; stroke-width: 1.3; }
	.grid { fill: none; stroke: #d6e4e5; stroke-width: 1; stroke-dasharray: 3 3; }
	.shape { fill: #177f732b; }
	.edge { fill: none; stroke: #187a75; stroke-width: 2.5; stroke-linecap: round; }
	.label { font: 600 14px Arial, sans-serif; }
	.blank { font: 16px Arial, sans-serif; }
	.value { font: bold 21px Georgia, serif; }
	.pulse { opacity: 0; }
	.compact .edge { stroke-width: 7; }
	.compact .boundary { stroke-width: 4; }
	.compact .shape { fill: #177f7336; }
	@media (prefers-reduced-motion: no-preference) {
		svg:not(.compact) .answer { animation: grow .48s cubic-bezier(.2, .8, .24, 1) both; }
		.pulse { animation: pulse .6s .34s ease-out; }
		.value { animation: score .38s .16s ease-out both; }
		svg:not(.compact) .edge { stroke-dasharray: 1; animation: draw .36s .16s ease-out backwards; }
		svg:not(.compact) .closing { animation-delay: .48s; }
		svg:not(.compact) .shape { animation: fill .5s .55s ease-out backwards; }
	}
	@keyframes grow { from { transform: scale(0); } to { transform: scale(1); } }
	@keyframes pulse { from { opacity: .4; r: 5px; } to { opacity: 0; r: 18px; } }
	@keyframes score { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: translateY(0); } }
	@keyframes draw { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }
	@keyframes fill { from { opacity: 0; } to { opacity: 1; } }
</style>
