<script lang="ts">
	import * as d3 from 'd3';
	import { onMount, onDestroy, untrack } from 'svelte';
	import type { Country } from '../explorer/types';
	import { windowLabel } from '../explorer/util';
	import { createJarLayout, constrainMarble, GDP_DOMAIN, HAPPINESS_DOMAIN, JAR_HEIGHT, JAR_WIDTH, type JarMarble } from './jarLayout';
	import { marbleNudges, MAX_NUDGE_SPEED, type NudgePoint } from './marbleNudge';
	import CountryBadge from './CountryBadge.svelte';

	let { countries, selected, onselect, year = 2025, identityInFlight = false }: {
		countries: Country[];
		selected: string | null;
		onselect: (whrName: string) => void;
		year?: number;
		identityInFlight?: boolean;
	} = $props();
	const uid = $props.id();
	const BODY = 'M150 94 L150 119 C150 135 82 145 68 191 C53 247 57 324 80 362 C99 393 167 398 360 398 C553 398 621 393 640 362 C663 324 667 247 652 191 C638 145 570 135 570 119 L570 94 Z';
	let svg = $state<SVGSVGElement>();
	let nodes = $state.raw<JarMarble[]>([]);
	let hovered = $state<string | null>(null);
	let focused = $state<string | null>(null);
	let reducedMotion = $state(false);
	let stirring = $state(false);
	let layoutVersion = $state(0);
	let announcement = $state('');
	let usingPointer = false;
	let simulation: d3.Simulation<JarMarble, undefined> | null = null;
	let stopTimer: ReturnType<typeof setTimeout> | undefined;
	let nudging = false;
	let nudgePoint: NudgePoint | null = null;
	const lastNudged = new Map<string, number>();
	let drag: { id: string; pointerId: number; startX: number; startY: number; moved: boolean; touch: boolean } | null = null;
	// D3 mutates its nodes. A position snapshot keeps the tooltip moving with its marble.
	let activeNode = $derived.by(() => {
		const node = nodes.find((n) => n.id === (hovered ?? focused));
		return node ? { ...node } : undefined;
	});
	let activeIndex = $derived(activeNode ? nodes.findIndex((n) => n.id === activeNode!.id) : -1);
	// Snapshot positions separately from D3's mutable objects. Each sphere moves as one group.
	let positionedNodes = $derived(nodes.map(node => ({ node, x: node.x, y: node.y })));
	let missingGdp = $derived(nodes.filter((n) => n.gdp === null).length);
	let missingHappiness = $derived(nodes.filter((n) => n.happiness === null).length);
	const exactGdp = (n: JarMarble) => n.gdp === null ? 'GDP unavailable' : `$${n.gdp.toLocaleString('en-US', { maximumFractionDigits: 0 })} GDP per capita`;
	const exactHappiness = (n: JarMarble) => n.happiness === null ? 'life evaluation unavailable' : `${n.happiness.toFixed(3)} life evaluation`;
	const label = (n: JarMarble) => `${n.country.name}. ${exactGdp(n)}. ${exactHappiness(n)}. ${windowLabel(year)} survey window.`;
	const publish = () => { if (simulation) nodes = [...simulation.nodes()]; };

	function stop(finish = false) {
		if (stopTimer) clearTimeout(stopTimer);
		stopTimer = undefined;
		nudging = false;
		if (simulation) {
			simulation.stop().alphaTarget(0);
			if (finish) {
				simulation.force('x', null).force('y', null);
				for (let i = 0; i < 220; i++) {
					simulation.tick();
					for (const node of simulation.nodes()) constrainMarble(node);
				}
				publish();
			}
		}
		stirring = false;
	}
	function wake(duration: number, alpha = 0.35) {
		if (!simulation) return;
		if (stopTimer) clearTimeout(stopTimer);
		nudging = false;
		if (reducedMotion) {
			for (let i = 0; i < 7; i++) {
				simulation.tick();
				for (const node of simulation.nodes()) constrainMarble(node);
			}
			publish();
			return;
		}
		simulation.alpha(alpha).restart();
		stopTimer = setTimeout(() => stop(true), duration);
	}
	function install(next: JarMarble[]) {
		const old = new Map(nodes.map((n) => [n.id, { x: n.x, y: n.y }]));
		stop();
		simulation?.on('tick', null);
		drag = null;
		nudgePoint = null;
		lastNudged.clear();
		if (!reducedMotion) {
			for (const node of next) {
				const previous = layoutVersion ? old.get(node.id) : null;
				node.x = previous?.x ?? node.x;
				node.y = previous?.y ?? node.y - 2;
				constrainMarble(node);
			}
		}
		nodes = next;
		simulation = d3.forceSimulation(next).stop()
			.force('collide', d3.forceCollide<JarMarble>((n) => n.r + 1.05).strength(1).iterations(3))
			.force('x', d3.forceX<JarMarble>((n) => n.targetX).strength(0.07))
			.force('y', d3.forceY<JarMarble>((n) => n.targetY).strength(0.16))
			.velocityDecay(0.6)
			.on('tick', () => {
				for (const node of simulation!.nodes()) constrainMarble(node);
				publish();
			});
		if (!reducedMotion) {
			stirring = layoutVersion > 0;
			wake(layoutVersion ? 1050 : 280, layoutVersion ? 0.8 : 0.18);
		}
	}
	$effect(() => {
		const next = createJarLayout(countries, year, 5609 + layoutVersion * 1013);
		untrack(() => install(next));
	});
	onMount(() => {
		const query = matchMedia('(prefers-reduced-motion: reduce)');
		const update = () => { reducedMotion = query.matches; if (reducedMotion) stop(true); };
		update();
		query.addEventListener('change', update);
		return () => query.removeEventListener('change', update);
	});
	onDestroy(() => { stop(); simulation?.on('tick', null); });
	function stir() {
		hovered = null;
		focused = null;
		layoutVersion += 1;
		announcement = 'The jar has been stirred. Every country keeps the same size and color; only its position changes.';
	}
	function localPoint(event: PointerEvent) {
		const matrix = svg?.getScreenCTM();
		return matrix ? new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse()) : null;
	}
	function stopNudging() {
		if (!nudging) return;
		stop();
		// After a brief coast, discard the tiny residual velocity instead of doing 220 settling ticks.
		for (const node of nodes) { node.vx = 0; node.vy = 0; }
	}
	function brush(event: PointerEvent) {
		const point = localPoint(event);
		if (!point || event.pointerType === 'touch') return;
		// Update identity only when the pointer moves, not when a moving SVG circle crosses it.
		// This keeps a resting pointer's country details stable during the brief collision response.
		const hit = nodes.find((node) => Math.hypot(node.x - point.x, node.y - point.y) <= node.r + 1);
		hovered = hit?.id ?? null;
		if (event.pointerType !== 'mouse' || event.buttons !== 0 || reducedMotion || !simulation || (stopTimer && !nudging)) {
			nudgePoint = null;
			return;
		}
		const current = { x: point.x, y: point.y, time: performance.now() };
		if (!nudgePoint) { nudgePoint = current; return; }
		if (current.time - nudgePoint.time < 45) return;
		const previous = nudgePoint;
		nudgePoint = current;
		const impulses = marbleNudges(nodes, previous, current, lastNudged);
		if (!impulses.length) return;
		for (const impulse of impulses) {
			const node = nodes.find((entry) => entry.id === impulse.id)!;
			const vx = (node.vx ?? 0) + impulse.vx;
			const vy = (node.vy ?? 0) + impulse.vy;
			const limit = Math.min(1, MAX_NUDGE_SPEED / Math.hypot(vx, vy));
			node.vx = vx * limit;
			node.vy = vy * limit;
			lastNudged.set(node.id, current.time);
		}
		if (stopTimer) clearTimeout(stopTimer);
		nudging = true;
		simulation.alpha(0.08).restart();
		stopTimer = setTimeout(stopNudging, 350);
	}
	function pointerDown(event: PointerEvent, node: JarMarble) {
		if (!event.isPrimary || event.button !== 0) return;
		stopNudging();
		nudgePoint = null;
		// Pin at pointer-down so a click cannot lose its target to a neighbour's momentum.
		node.fx = node.x;
		node.fy = node.y;
		node.vx = 0;
		node.vy = 0;
		usingPointer = true;
		focused = null;
		hovered = node.id;
		drag = { id: node.id, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, moved: false, touch: event.pointerType === 'touch' };
		svg?.setPointerCapture(event.pointerId);
	}
	function pointerMove(event: PointerEvent) {
		if (!drag) { brush(event); return; }
		if (drag.pointerId !== event.pointerId) return;
		const dx = event.clientX - drag.startX;
		const dy = event.clientY - drag.startY;
		if (!drag.moved && Math.hypot(dx, dy) < 5) return;
		// Vertical touch gestures remain page scrolling; horizontal gestures can move a marble.
		if (!drag.moved && drag.touch && Math.abs(dy) > Math.abs(dx) * 1.15) {
			cancelDrag(event);
			return;
		}
		const p = localPoint(event);
		const node = nodes.find((n) => n.id === drag!.id);
		if (!p || !node) return;
		drag.moved = true;
		node.x = p.x;
		node.y = p.y;
		constrainMarble(node);
		node.fx = node.x;
		node.fy = node.y;
		hovered = node.id;
		wake(1400, 0.25);
		publish();
	}
	function release(event: PointerEvent, choose: boolean) {
		if (!drag || drag.pointerId !== event.pointerId) return;
		const finished = drag;
		drag = null;
		nudgePoint = null;
		const node = nodes.find((n) => n.id === finished.id);
		if (node) { node.fx = null; node.fy = null; }
		if (svg?.hasPointerCapture(event.pointerId)) svg.releasePointerCapture(event.pointerId);
		if (finished.moved) {
			simulation?.force('x', null).force('y', null);
			if (reducedMotion) stop(true); else wake(300, 0.15);
		} else if (choose && node) onselect(node.id);
	}
	const cancelDrag = (event: PointerEvent) => { release(event, false); hovered = null; };
	function keyboard(event: KeyboardEvent) {
		if (!nodes.length) return;
		if (['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End', 'Enter', ' ', 'Escape'].includes(event.key)) {
			stopNudging();
			nudgePoint = null;
		}
		const current = Math.max(0, nodes.findIndex((n) => n.id === (focused ?? selected)));
		let next = current;
		if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (current + 1) % nodes.length;
		else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (current - 1 + nodes.length) % nodes.length;
		else if (event.key === 'Home') next = 0;
		else if (event.key === 'End') next = nodes.length - 1;
		else if (event.key === 'Enter' || event.key === ' ') {
			event.preventDefault();
			onselect(nodes[current].id);
			return;
		} else if (event.key === 'Escape') { hovered = null; focused = null; return; }
		else return;
		event.preventDefault();
		usingPointer = false;
		hovered = null;
		focused = nodes[next].id;
	}
</script>

<div class="country-jar">
	<div class="jar-scene">
		<svg bind:this={svg} class="jar-svg" viewBox={`0 0 ${JAR_WIDTH} ${JAR_HEIGHT}`} role="listbox" tabindex="0"
			aria-label={`${countries.length} country marbles. Use arrow keys to browse alphabetically, Enter to choose, and Escape to dismiss details.`}
			aria-activedescendant={activeIndex >= 0 ? `${uid}-marble-${activeIndex}` : undefined} aria-describedby={`${uid}-legend`}
			onkeydown={keyboard} onfocus={() => { if (!usingPointer) focused = selected ?? nodes[0]?.id ?? null; }}
			onblur={() => { focused = null; usingPointer = false; }}
			onpointermove={pointerMove} onpointerup={(event) => release(event, true)} onpointercancel={cancelDrag}
			onpointerleave={() => { nudgePoint = null; if (!drag) hovered = null; }}>
			<defs>
				<linearGradient id={`${uid}-glass`} x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#e5f2f6" stop-opacity=".65" /><stop offset=".18" stop-color="#fcffff" stop-opacity=".35" /><stop offset=".8" stop-color="#eef9fc" stop-opacity=".2" /><stop offset="1" stop-color="#c8e2eb" stop-opacity=".6" /></linearGradient>
				<linearGradient id={`${uid}-rim`} x1="0" x2="0" y1="0" y2="1"><stop stop-color="#fff" /><stop offset=".52" stop-color="#e4f2f7" /><stop offset="1" stop-color="#bfd8e2" /></linearGradient>
				<radialGradient id={`${uid}-shadow`}><stop stop-color="#638ba3" stop-opacity=".17" /><stop offset="1" stop-color="#638ba3" stop-opacity="0" /></radialGradient>
				<linearGradient id={`${uid}-legend-ramp`}>{#each d3.range(0, 1.01, .1) as t (t)}<stop offset={t} stop-color={d3.interpolateViridis(t)} />{/each}</linearGradient>
				<clipPath id={`${uid}-interior`}><path d={BODY} /></clipPath>
			</defs>
			<g aria-hidden="true" class="glass-art">
				<ellipse cx="360" cy="405" rx="300" ry="27" fill={`url(#${uid}-shadow)`} />
				<path d={BODY} fill={`url(#${uid}-glass)`} stroke="#b4cedb" stroke-width="1.6" />
				<path d="M150 110 C247 120 473 120 570 110" fill="none" stroke="#b1cfdc" stroke-opacity=".55" stroke-width="1.5" />
				<path d="M87 355 C135 384 581 384 633 355" fill="none" stroke="#a8c5d4" stroke-opacity=".25" stroke-width="5" />
			</g>
			<g clip-path={`url(#${uid}-interior)`}>
				{#each positionedNodes as { node, x, y }, i (node.id)}
					<g id={`${uid}-marble-${i}`} data-jar-country={node.id} transform={`translate(${x} ${y})`} role="option" tabindex="-1" aria-selected={selected === node.id} aria-label={label(node)} class="marble"
						class:chosen={selected === node.id} class:active={activeNode?.id === node.id} class:in-flight={identityInFlight && selected === node.id}
						onpointerdown={(event) => pointerDown(event, node)}>
						{#if selected === node.id || activeNode?.id === node.id}<circle cx="0" cy="0" r={node.r + 2.7} fill="none" stroke="#315a68" stroke-opacity=".75" stroke-width={selected === node.id ? 1.1 : .8} />{/if}
						<circle class="marble-hit" cx="0" cy="0" r={node.r} fill="transparent" aria-hidden="true" />
						<CountryBadge country={node.country} {year} size={node.r * 2} x={-node.r} y={-node.r} />
					</g>
				{/each}
			</g>
			<g aria-hidden="true" class="glass-art">
				<path d="M139 145 C108 164 89 185 84 220" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".85" />
				<path d="M79 238 C75 273 79 310 88 330" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".72" />
				<path d="M636 208 C644 254 643 303 631 330" fill="none" stroke="#faffff" stroke-width="4" stroke-linecap="round" opacity=".55" />
				<path d="M104 374 C192 391 537 391 617 374" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".7" />
				<path d="M142 80 L578 80 Q590 80 590 91 L590 102 Q590 112 578 112 L142 112 Q130 112 130 102 L130 91 Q130 80 142 80 Z" fill={`url(#${uid}-rim)`} stroke="#b8d1df" stroke-width="1.5" />
				<ellipse cx="360" cy="80" rx="230" ry="13" fill="#edf7fc" stroke="#b8d1df" stroke-width="1.5" />
				<ellipse cx="360" cy="80" rx="218" ry="7" fill="#d8eaf2" fill-opacity=".5" stroke="#c8dce7" />
				<path d="M152 99 Q360 112 568 99" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round" />
			</g>
		</svg>
		{#if activeNode}
			<div class="marble-tooltip" aria-hidden="true" style={`left:clamp(125px, ${activeNode.x / JAR_WIDTH * 100}%, calc(100% - 125px));top:${Math.max(13, (activeNode.y - activeNode.r - 9) / JAR_HEIGHT * 100)}%`}>
				<div class="tooltip-heading"><CountryBadge country={activeNode.country} {year} size={48} /><strong>{activeNode.country.name}</strong></div>
				<span>{activeNode.gdp === null ? 'GDP unavailable' : `$${activeNode.gdp.toLocaleString('en-US')} GDP per capita`}</span>
				<span>{activeNode.happiness === null ? 'Life evaluation unavailable' : `${activeNode.happiness.toFixed(3)} / 10 life evaluation`}</span>
				<small>{windowLabel(year)} survey window</small>
			</div>
		{/if}
		<button class="stir" onclick={stir} disabled={countries.length < 2} aria-label="Stir the jar and rearrange country marbles">{stirring ? 'Stir again' : 'Stir the jar'}</button>
	</div>
	<div class="jar-legend" id={`${uid}-legend`}>
		<span class="size-key" aria-hidden="true"><i></i><i></i></span><span>Size: GDP (log)</span>
		<span class="legend-divider" aria-hidden="true">·</span>
		<span>Happiness</span><span class="color-key"><small>low</small><span class="color-ramp" aria-hidden="true"></span><small>high</small></span>
	</div>
	<p class="move-hint">Hover to meet a country. Click to follow its story.</p>
	<details class="jar-method">
		<summary>How to read and move the marbles</summary>
		<p>One marble per country; {countries.length} countries remain in the jar, including those with missing data. Click or tap to choose. Drag with a mouse, or drag sideways on touch screens; vertical swipes scroll the page. Stir rearranges positions without changing any values.</p>
		<p>Tonal flag engravings help identify countries; hover or use the keyboard to see a larger sphere and the full country name. Two records without a flag pattern use letters. The sphere's color shows happiness. Brush the pointer past the marbles to gently nudge them; their size and color stay unchanged.</p>
		<p>Marble area grows linearly with the logarithm of GDP per capita, using a fixed ${GDP_DOMAIN[0].toLocaleString('en-US')}–${GDP_DOMAIN[1].toLocaleString('en-US')} PPP-dollar scale. Area is <strong>not</strong> directly proportional to GDP. Color follows a continuous Viridis scale from {HAPPINESS_DOMAIN[0]} (dark purple) to {HAPPINESS_DOMAIN[1]} (yellow) in life-evaluation points; the measure itself runs from 0 to 10.</p>
		<p>A dashed outline means missing GDP ({missingGdp} countries); these receive a small marker size, not a zero value. Gray means missing life evaluation ({missingHappiness} countries). All values refer to the survey window ending in {year}, displayed as {windowLabel(year)}. Missing values are never carried forward from another window.</p>
		<p>Keyboard: Tab into the jar once, use arrow keys to browse countries alphabetically, Home or End to jump, and Enter or Space to choose. Escape hides details. The country search provides a faster route to any country. Motion stops after each interaction and respects reduced-motion settings. Marble positions have no statistical meaning.</p>
	</details>
	<p class="sr-only" role="status" aria-live="polite">{announcement}</p>
</div>

<style>
	.country-jar { width: 100%; max-width: 780px; margin: 0 auto; color: #18394e; }
	.jar-scene { position: relative; width: 100%; }
	.jar-svg { display: block; width: 100%; height: auto; overflow: visible; touch-action: pan-y; outline: none; border-radius: 24px; }
	.jar-svg:focus-visible { outline: 2px solid #739eae; outline-offset: -10px; }
	.glass-art { pointer-events: none; }
	.marble { cursor: pointer; }
	.marble:active { cursor: grabbing; }
	.marble.in-flight { opacity: 0; pointer-events: none; }
	.marble-tooltip { position: absolute; z-index: 2; transform: translate(-50%, -100%); box-sizing: border-box; min-width: 200px; max-width: 250px; padding: 10px 13px 9px; border: 1px solid #d4e2e8; border-radius: 10px; background: #fffffff5; box-shadow: 0 5px 20px #244b6112; pointer-events: none; text-align: left; }
	.tooltip-heading { display: flex; align-items: center; gap: 9px; margin: -2px 0 7px; }
	.marble-tooltip strong { display: block; font-size: 17px; line-height: 1.25; color: #17374c; }
	.marble-tooltip span { display: block; font-size: 14px; line-height: 1.55; color: #506c7e; white-space: nowrap; font-variant-numeric: tabular-nums; }
	.marble-tooltip small { display: block; font-size: 12px; line-height: 1.5; color: #91a4b0; margin-top: 4px; }
	.stir { position: absolute; top: 8%; right: 4%; padding: 8px 12px; border: 1px solid #d2e2e8; border-radius: 20px; background: #ffffffd9; color: #668492; font-family: inherit; font-size: 14px; font-weight: 500; line-height: 1.2; cursor: pointer; box-shadow: 0 2px 8px #244b6104; }
	.stir:hover:not(:disabled) { color: #18394e; background: white; border-color: #9db9c6; }
	.stir:disabled { opacity: .45; cursor: default; }
	.stir:focus-visible, summary:focus-visible { outline: 2px solid #3d8890; outline-offset: 4px; }
	.jar-legend { display: flex; align-items: center; justify-content: center; gap: 8px; color: #617f91; font-size: 14px; line-height: 1.5; margin-top: -3px; }
	.size-key { display: inline-flex; align-items: flex-end; gap: 3px; height: 15px; }
	.size-key i { display: block; width: 7px; height: 7px; border-radius: 50%; background: #8aa6b7; }
	.size-key i + i { width: 12px; height: 12px; background: #6d91a7; }
	.color-ramp { width: 46px; height: 8px; border-radius: 6px; background: linear-gradient(90deg, #440154, #3b528b, #21918c, #5ec962, #fde725); margin-left: 2px; }
	.color-key {display:inline-flex;align-items:center;gap:4px;}.color-key small{font-size:11px;}.move-hint{text-align:center;color:#65808d;font-size:13px;margin:12px 0 0;}
	.legend-divider { color: #bbcbd3; margin: 0 3px; }
	.jar-method { width: min(610px, 92%); margin: 15px auto 0; color: #7d95a3; font-size: 14px; line-height: 1.65; }
	.jar-method summary { width: fit-content; margin: 0 auto; cursor: pointer; color: #839aa7; font-size: 13px; }
	.jar-method p { margin: 11px 0; }
	.jar-method strong { font-weight: 600; }
	.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
	@media (max-width: 520px) {
		.jar-legend { gap: 5px; }
		.legend-divider { margin: 0 1px; }
		.color-ramp { width: 30px; }
		.stir { top: 1%; right: 2%; padding: 6px 9px; }
		.marble-tooltip { padding: 8px 10px; }
	}
</style>
