<script lang="ts">
	import favicon from '#lib/assets/favicon.svg';
	import { page } from '$app/state';
	import { asset, resolve } from '$app/paths';
	import type { Snippet } from 'svelte';

	let { children }: { children: Snippet } = $props();
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

{#if page.route.id !== '/journey'}
<nav class="site-nav" aria-label="Views">
	<a class="brand" href={resolve('/explorer')} aria-label="Money & Happiness, home">
		<img src={asset('brand/logo.svg')} alt="" width="30" height="30" />
		<span>Money &amp; Happiness</span>
	</a>
	<div class="links">
		<a href={resolve('/journey')} class="bonus-link">The country jar</a>
		<a href={resolve('/')} class:on={page.route.id === '/'}>World map</a>
		<a href={resolve('/explorer')} class:on={page.route.id === '/explorer'}>Explorer</a>
		<a href={resolve('/bonus')} class:on={page.route.id === '/bonus'} class="bonus-link">Bonus Lab</a>
	</div>
</nav>
{/if}

{@render children()}

<style>
	.site-nav {
		display: flex; justify-content: space-between; align-items: center; gap: 22px; padding: 10px 40px;
		font: 700 14px/1.2 Arial, Helvetica, sans-serif; background: #FFFFFF; border-bottom: 1px solid #E8EDF3;
	}
	.brand { display: flex; align-items: center; gap: 10px; color: #0F172A; text-decoration: none; font-size: 16px; }
	.brand img { display: block; }
	.links { display: flex; gap: 22px; }
	.links a { color: #64748B; text-decoration: none; padding-bottom: 3px; border-bottom: 2px solid transparent; }
	.links a.on { color: #0F172A; border-bottom-color: #0F172A; }
	.links .bonus-link { color: #177F73; }
	@media (max-width: 600px) { .site-nav { padding: 12px 16px; gap: 14px; flex-wrap: wrap; } .links { gap: 18px; } .brand { font-size: 15px; } }
</style>
