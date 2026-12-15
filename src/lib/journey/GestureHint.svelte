<script lang="ts">
	import { HOLD_MS } from './gestureInput';
</script>

<div class="guide" style:--hold={HOLD_MS + 'ms'}>
	<div>
		<svg viewBox="0 0 200 166" aria-hidden="true">
			<path class="rail" d="M158 39V127m-5-83 5-6 5 6m-10 77 5 6 5-6" />
			<g class="float">
				<path class="hand" d="M71 140l-1-15c-1-9-12-17-17-26L35 74c-4-7 4-12 10-7l19 18-3-49c-.6-10 13-12 14-1l3 31 1-43c0-10 14-11 14 0l1 42 4-35c1-10 15-8 14 2l-3 39 7-22c3-9 15-6 13 4l-7 42c-1 12-9 20-10 30l-1 15c-11 4-29 4-40 0Z" />
				<path class="crease" d="M64 85c10-1 20 8 22 20m-8-25c9-4 21-6 31-2M78 124c8 2 17 2 26 0" />
				<circle cx="158" cy="83" r="5" class="dot" />
			</g>
		</svg>
		<h3>Move to rate</h3>
		<p>Raise an open hand to increase your score. Lower it to decrease it.</p>
	</div>
	<div>
		<svg viewBox="0 0 200 166" aria-hidden="true">
			<g class="approve">
				<path class="hand" d="M35 81l19-3c12-2 22-17 27-30l4-21c2-10 14-6 16 3 3 11-1 24-5 35l30-1c14 0 15 16 5 19 10 2 9 16 0 18 7 4 5 15-3 17 6 7 0 16-10 16H88c-14 0-22-6-33-6H35c-4-11-4-34 0-47Z" />
				<path class="crease" d="M131 83h-22c-10 0-11-11-6-15m28 33h-25c-11 0-12-15-3-19m25 36h-20c-10 0-12-13-5-17m10 33c-10 0-12-11-6-16M96 65l-2 7c-2 9-9 16-18 19m-21-7c-3 11-3 25 0 35" />
			</g>
			<circle class="clock" cx="154" cy="33" r="17" />
			<circle class="timer" cx="154" cy="33" r="17" pathLength="1" transform="rotate(-90 154 33)" />
			<path class="tick" d="m147 33 5 5 9-10" />
		</svg>
		<h3>Hold to save</h3>
		<p>Hold a thumbs-up for {HOLD_MS / 1000} seconds, then open your hand for the next question.</p>
	</div>
</div>

<style>
	.guide {
		display: grid; grid-template-columns: 1fr 1fr; position: relative;
		padding: 20px 6px 25px; border-radius: 18px;
		background: radial-gradient(ellipse at 50% 95%, #fafbfb, #ebeff1);
		border: 1px solid #e2e8ea;
	}
	.guide::after { content: ''; position: absolute; inset: 15% auto 15% 50%; border-left: 1px solid #d8e0e3; }
	.guide > div { display: flex; flex-direction: column; align-items: center; padding: 0 12px; }
	svg { width: 100%; max-width: 200px; height: clamp(110px, 21svh, 170px); overflow: visible; fill: none; stroke-linecap: round; stroke-linejoin: round; }
	.hand { fill: #73808c; fill-opacity: .23; stroke: #61707b; stroke-opacity: .84; stroke-width: 2; }
	.crease { stroke: #667683; stroke-opacity: .63; stroke-width: 1.5; }
	.rail { stroke: #638889; stroke-width: 1.8; }
	.dot { fill: #177f79; stroke: white; stroke-width: 2; }
	.clock, .timer, .tick { stroke: #b5c6c7; stroke-width: 2.5; }
	.timer, .tick { stroke: #147d75; }
	h3 { margin: 2px 0 6px; color: #193c49; font: normal 22px/1.15 Georgia, serif; }
	p { max-width: 248px; margin: 0; font: 14px/1.5 Arial, sans-serif; color: #4b626f; text-wrap: pretty; }
	@media (prefers-reduced-motion: no-preference) {
		.float { animation: float 3.6s ease-in-out infinite; }
		.float circle { animation: slide 3.6s ease-in-out infinite; }
		.approve { transform-origin: 56px 103px; animation: approve calc(4 * var(--hold)) ease infinite; }
		.timer { stroke-dasharray: 1; animation: hold calc(4 * var(--hold)) linear infinite; }
		.tick { animation: confirm calc(4 * var(--hold)) ease infinite; }
	}
	@keyframes float { 0%, 100% { transform: translateY(11px); } 50% { transform: translateY(-11px); } }
	@keyframes slide { 0%, 100% { transform: translateY(21px); } 50% { transform: translateY(-21px); } }
	@keyframes approve { 0%, 82%, 100% { transform: rotate(7deg); } 22%, 67% { transform: rotate(-2deg); } }
	/* A quarter of this loop is the actual hold time. */
	@keyframes hold { 0%, 22% { stroke-dashoffset: 1; } 47%, 80% { stroke-dashoffset: 0; opacity: 1; } 86%, 100% { stroke-dashoffset: 0; opacity: 0; } }
	@keyframes confirm { 0%, 46%, 86%, 100% { opacity: 0; } 53%, 80% { opacity: 1; } }
</style>
