<script lang="ts">
	// A few outline icons from Tabler Icons (MIT license, tabler.io/icons), inlined so the page needs no icon font.
	const PATHS: Record<string, string[]> = {
		click: [
			'M8 13v-8.5a1.5 1.5 0 0 1 3 0v7.5',
			'M11 11.5v-2a1.5 1.5 0 0 1 3 0v2.5',
			'M14 10.5a1.5 1.5 0 0 1 3 0v1.5',
			'M17 11.5a1.5 1.5 0 0 1 3 0v4.5a6 6 0 0 1 -6 6h-2h.208a6 6 0 0 1 -5.012 -2.7l-.196 -.3c-.312 -.479 -1.407 -2.388 -3.286 -5.728a1.5 1.5 0 0 1 .536 -2.022a1.867 1.867 0 0 1 2.28 .28l1.47 1.47',
			'M5 3l-1 -1',
			'M4 7h-1',
			'M14 3l1 -1',
			'M15 6h1'
		],
		drag: ['M9 18l3 3l3 -3', 'M12 15v6', 'M15 6l-3 -3l-3 3', 'M12 3v6'],
		spin: ['M19.95 11a8 8 0 1 0 -.5 4', 'M19.5 20v-5h-5'],
		world: ['M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0', 'M3.6 9h16.8', 'M3.6 15h16.8', 'M11.5 3a17 17 0 0 0 0 18', 'M12.5 3a17 17 0 0 1 0 18'],
		chart: [
			'M3 3v18h18',
			'M9 9m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0',
			'M19 7m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0',
			'M14 15m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0',
			'M10.16 10.62l2.34 2.88',
			'M15.088 13.328l2.837 -4.586'
		],
		sliders: [
			'M14 6m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0', 'M4 6l8 0', 'M16 6l4 0',
			'M8 12m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0', 'M4 12l2 0', 'M10 12l10 0',
			'M17 18m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0', 'M4 18l11 0', 'M19 18l1 0'
		],
		timeline: [
			'M4 16l6 -7l5 5l5 -6',
			'M15 14m-1 0a1 1 0 1 0 2 0a1 1 0 1 0 -2 0',
			'M10 9m-1 0a1 1 0 1 0 2 0a1 1 0 1 0 -2 0',
			'M4 16m-1 0a1 1 0 1 0 2 0a1 1 0 1 0 -2 0',
			'M20 8m-1 0a1 1 0 1 0 2 0a1 1 0 1 0 -2 0'
		],
		play: ['M7 4v16l13 -8z'],
		hover: [
			'M7.904 17.563a1.2 1.2 0 0 0 2.228 .308l2.09 -3.093l4.907 4.907a1.067 1.067 0 0 0 1.509 0l1.047 -1.047a1.067 1.067 0 0 0 0 -1.509l-4.907 -4.907l3.113 -2.09a1.2 1.2 0 0 0 -.309 -2.228l-13.582 -3.904l3.904 13.563z'
		]
	};
	let { name, size = 20 }: { name: keyof typeof PATHS; size?: number } = $props();
</script>

<svg class="icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
	{#each PATHS[name] as d (d)}<path {d} />{/each}
</svg>

<style>
	.icon { flex: none; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
</style>
