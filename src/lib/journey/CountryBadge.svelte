<script lang="ts">
	import { asset } from '$app/paths';
	import { interpolateRgb, interpolateViridis } from 'd3';
	import type { Country } from '../explorer/types';
	import { HAPPINESS_DOMAIN } from './jarLayout';
	import { etchedFlagPath, flagFallback } from './flags';

	let { country, year = 2025, size = 48, x, y, shell = true }: {
		country: Country;
		year?: number;
		size?: number;
		x?: number;
		y?: number;
		shell?: boolean;
	} = $props();
	const uid = $props.id();
	let path = $derived(etchedFlagPath(country));
	let point = $derived(country.series.find(p => p.y === year));
	let missingGdp = $derived(point?.gdp == null || !Number.isFinite(point.gdp) || point.gdp <= 0);
	let tone = $derived(!point || !Number.isFinite(point.ladder) ? '#a9b6c0' : interpolateViridis(Math.max(0, Math.min(1, (point.ladder - HAPPINESS_DOMAIN[0]) / (HAPPINESS_DOMAIN[1] - HAPPINESS_DOMAIN[0])))));
</script>

<svg class="country-badge" {x} {y} width={size} height={size} viewBox="0 0 100 100" aria-hidden="true" focusable="false">
	<defs>
		<clipPath id={`${uid}-surface`}><circle cx="50" cy="50" r="50" /></clipPath>
		{#if path}
			<mask id={`${uid}-engraving`} maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100" style="mask-type:luminance">
				<image href={asset(path as Parameters<typeof asset>[0])} x="0" y="0" width="100" height="100" />
			</mask>
		{/if}
		{#if shell}
			<radialGradient id={`${uid}-glass`} cx=".3" cy=".2" r=".85">
				<stop stop-color={interpolateRgb(tone, '#ffffff')(.42)} />
				<stop offset=".38" stop-color={interpolateRgb(tone, '#ffffff')(.1)} />
				<stop offset=".68" stop-color={tone} />
				<stop offset="1" stop-color={interpolateRgb(tone, '#173545')(.23)} />
			</radialGradient>
			<radialGradient id={`${uid}-glaze`} cx=".33" cy=".2" r=".8">
				<stop stop-color="white" stop-opacity=".16" />
				<stop offset=".46" stop-color="white" stop-opacity="0" />
				<stop offset="1" stop-color="#123443" stop-opacity=".12" />
			</radialGradient>
		{/if}
	</defs>
	<g clip-path={`url(#${uid}-surface)`}>
		{#if shell}<circle cx="50" cy="50" r="50" fill={`url(#${uid}-glass)`} />{/if}
		{#if path}
			<!-- The flag changes only the surface's lightness; the happiness hue fills the whole sphere. -->
			<circle cx="50" cy="50" r="50" fill="white" opacity=".38" mask={`url(#${uid}-engraving)`} />
		{:else}
			<text x="50" y="52" dominant-baseline="middle" text-anchor="middle" fill="white" fill-opacity=".8" font-family="Arial, sans-serif" font-size="26" font-weight="600" letter-spacing=".5">{flagFallback(country)}</text>
		{/if}
		{#if shell}
			<circle cx="50" cy="50" r="50" fill={`url(#${uid}-glaze)`} />
			<path d="M17 32 A39 39 0 0 1 35 15" fill="none" stroke="white" stroke-opacity=".5" stroke-width="2.3" stroke-linecap="round" />
			<circle cx="50" cy="50" r="49" fill="none" stroke={interpolateRgb(tone, '#17374c')(.28)} stroke-width={missingGdp ? 2.5 : 1.5} stroke-dasharray={missingGdp ? '7 5' : undefined} />
		{/if}
	</g>
</svg>

<style>
	.country-badge { display: block; flex: 0 0 auto; pointer-events: none; overflow: visible; }
</style>
