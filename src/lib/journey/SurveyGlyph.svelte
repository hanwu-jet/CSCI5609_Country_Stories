<script lang="ts">
	let { values, maxima, ariaLabel = 'Survey factor fingerprint' }: {
		values: (number | null)[];
		maxima: number[];
		ariaLabel?: string;
	} = $props();

	const factors = [
		{ label: 'Social support', code: 'S', color: '#16A18F' },
		{ label: 'Freedom', code: 'F', color: '#D99A1E' },
		{ label: 'Generosity', code: 'Ge', color: '#EB6834' },
		{ label: 'Low corruption', code: 'C', color: '#8A79BD' },
		{ label: 'Healthy life', code: 'H', color: '#7BBF35' }
	];
	const radius = 38;
	const center = 54;
	const point = (index: number, distance: number) => {
		const angle = index * Math.PI * 2 / factors.length - Math.PI / 2;
		return { x: center + Math.cos(angle) * distance, y: center + Math.sin(angle) * distance };
	};
	const ring = (distance: number) => factors.map((_, index) => {
		const p = point(index, distance);
		return `${p.x},${p.y}`;
	}).join(' ');
	const valuePoints = $derived(values.map((value, index) => {
		const normalized = maxima[index] > 0 && value != null ? Math.max(0, Math.min(1, value / maxima[index])) : 0;
		const p = point(index, radius * normalized);
		return `${p.x},${p.y}`;
	}).join(' '));
</script>

<svg viewBox="0 0 108 108" role="img" aria-label={ariaLabel}>
	<title>{ariaLabel}</title>
	<polygon points={ring(radius)} class="outer-ring" />
	<polygon points={ring(radius / 2)} class="inner-ring" />
	{#each factors as factor, index (factor.code)}
		{@const spoke = point(index, radius)}
		<line x1={center} y1={center} x2={spoke.x} y2={spoke.y} stroke={factor.color} stroke-opacity=".23" />
		<text x={point(index, radius + 10).x} y={point(index, radius + 10).y} fill={factor.color} text-anchor="middle" dominant-baseline="middle">{factor.code}</text>
	{/each}
	<polygon points={valuePoints} class="value-shape" />
	{#each values as value, index (index)}
		{@const normalized = maxima[index] > 0 && value != null ? Math.max(0, Math.min(1, value / maxima[index])) : 0}
		{@const mark = point(index, radius * normalized)}
		<circle cx={mark.x} cy={mark.y} r="2.2" fill={factors[index].color} />
	{/each}
</svg>

<style>
	svg { display: block; width: 100%; max-width: 190px; height: auto; overflow: visible; }
	.outer-ring { fill: #fff; stroke: #dce5ed; stroke-width: .8; }
	.inner-ring { fill: none; stroke: #e2e8f0; stroke-width: .8; stroke-dasharray: 2 2; }
	.value-shape { fill: #177f7328; stroke: #177f73; stroke-width: 1.8; stroke-linejoin: round; }
	text { font: 700 7px Arial, sans-serif; }
</style>
