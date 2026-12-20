<script lang="ts">
	import { onDestroy, tick } from 'svelte';
	import type { ExplorerData } from '../explorer/types';
	import { factors, matchCountries } from './countrySurvey';
	import { createGestureInput, HOLD_MS } from './gestureInput';
	import { startHandCamera } from './handCamera';
	import GestureHint from './GestureHint.svelte';
	import SurveyGlyph from './SurveyGlyph.svelte';

	let { open = $bindable(false), data = null, onselect }: {
		open?: boolean;
		data?: ExplorerData | null;
		onselect?: (whrName: string) => void;
	} = $props();

	let dialog: HTMLDialogElement;
	let video = $state<HTMLVideoElement>();
	let mode = $state<'hint' | 'requesting' | 'camera' | 'manual' | 'results'>('hint');
	let score = $state(5);
	let answers = $state<number[]>([]);
	let reviewing = $state(false);
	let status = $state('');
	let error = $state('');
	let hold = $state(0);
	let announcement = $state('');
	let stopCamera: (() => void) | undefined;
	let input = createGestureInput();

	const question = $derived(factors[answers.length]);
	const matches = $derived(mode === 'results' && data ? matchCountries(data.countries, answers) : []);

	function releaseCamera() {
		stopCamera?.();
		stopCamera = undefined;
		hold = 0;
	}

	function useSlider() {
		releaseCamera();
		mode = 'manual';
	}

	function saveAnswer() {
		if (!question || (mode !== 'manual' && mode !== 'camera')) return;
		announcement = `${question.label} saved, ${score} out of 10.`;
		answers = [...answers, score];
		if (answers.length === factors.length) {
			releaseCamera();
			mode = 'results';
			return;
		}
		score = 5;
		hold = 0;
		input.saved();
		status = 'Open your hand to continue';
	}

	function startCamera() {
		if (mode !== 'hint') return;
		mode = 'requesting';
		error = '';
		input = createGestureInput();
		stopCamera = startHandCamera({
			async preview() {
				mode = 'camera';
				status = 'Starting hand tracking…';
				await tick();
				if (!video) throw new Error('The camera preview was closed.');
				return video;
			},
			onHand(hand) {
				const reading = input.read(hand, performance.now());
				hold = reading.kind === 'hold' ? reading.progress : 0;
				switch (reading.kind) {
					case 'no-hand': status = 'Show one hand'; break;
					case 'release': status = 'Open your hand to continue'; break;
					case 'hold': status = 'Hold to save…'; break;
					case 'save': saveAnswer(); break;
					case 'move':
						score = Math.max(0, Math.min(10, score + reading.step));
						status = 'Hand detected';
						break;
				}
			},
			onError(message) {
				error = message;
				useSlider();
			}
		});
	}

	function resetSurvey() {
		releaseCamera();
		answers = [];
		reviewing = false;
		score = 5;
		error = status = announcement = '';
		mode = 'hint';
	}

	function closeSurvey() {
		releaseCamera();
		open = false;
		if (dialog?.open) dialog.close();
	}

	function choose(whrName: string) {
		onselect?.(whrName);
		closeSurvey();
	}

	$effect(() => {
		if (open && dialog && !dialog.open) {
			resetSurvey();
			dialog.showModal();
		} else if (!open && dialog?.open) {
			closeSurvey();
		}
	});

	onDestroy(releaseCamera);
</script>

{#snippet cameraIcon()}
	<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true">
		<path d="M8 7l2-3h4l2 3h4a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z" />
		<circle cx="12" cy="13" r="4" />
	</svg>
{/snippet}

<dialog bind:this={dialog} onclose={closeSurvey} aria-labelledby="country-survey-title" class:intro={mode === 'hint' || mode === 'requesting'}>
	<button class="close" aria-label="Close country survey" onclick={closeSurvey}>
		<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M4 4l12 12M16 4 4 16" /></svg>
	</button>
	{#if mode === 'hint' || mode === 'requesting'}
		<div class="welcome">
			<h2 id="country-survey-title">What matters <em>to you?</em></h2>
			<p class="subtitle">Rate five factors from 0 to 10 to find countries with a similar profile.</p>
			<GestureHint />
			<div class="start-actions">
				<button class="primary" onclick={startCamera} disabled={mode === 'requesting'}>
					{@render cameraIcon()}
					{mode === 'requesting' ? 'Waiting for permission…' : 'Start camera'}
				</button>
				<button class="secondary" onclick={useSlider}>Use slider instead</button>
			</div>
			<p class="privacy" role="status">
				{mode === 'requesting' ? 'Allow camera access in your browser or continue with the slider.' : 'Hand tracking runs in your browser. No video is recorded.'}
			</p>
		</div>
	{:else}
		<div class="survey-grid">
			<div class="controls">
				{#if mode === 'results'}
					<div class="results">
						<p class="eyebrow">All {factors.length} answers saved</p>
						<h2 id="country-survey-title" aria-live="polite">{reviewing ? 'Your answers' : 'Your closest matches'}</h2>
						{#if reviewing}
							<dl>
								{#each factors as factor, i (factor.key)}
									<div>
										<dt>{factor.question}</dt>
										<dd style:color={factor.ink}>{answers[i]} / 10</dd>
									</div>
								{/each}
							</dl>
						{:else}
							<p class="summary">Choose a country to follow its story.</p>
							<div class="matches">
								{#each matches as match (match.country.whrName)}
									<button class="match" onclick={() => choose(match.country.whrName)} aria-label={`Select ${match.country.name}`}>
										<SurveyGlyph compact scores={match.scores} ariaLabel={match.country.name + ' factor profile'} />
										<span><strong>{match.country.name}</strong>{Math.round((1 - match.distance) * 100)}% factor match</span>
										<svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M2 10h15m-6-6 6 6-6 6" /></svg>
									</button>
								{:else}
									<p class="summary">No complete country profiles are available.</p>
								{/each}
							</div>
							<p class="note">We compare your scores with normalized World Happiness Report factors. Similarity alone cannot predict your happiness.</p>
						{/if}
						<div class="result-actions">
							<button class="secondary" onclick={() => reviewing = !reviewing}>{reviewing ? 'Back to matches' : 'Review answers'}</button>
							<button class="secondary" onclick={resetSurvey}>Take it again</button>
						</div>
					</div>
				{:else}
					<div class="answer-panel" class:camera={mode === 'camera'} style:--color={question.color} style:--ink={question.ink}>
						<p class="eyebrow">Question {answers.length + 1} of {factors.length}<span>{question.label}</span></p>
						{#if mode === 'camera'}
								<div class="camera-stage">
								<video bind:this={video} autoplay muted playsinline aria-label="Camera preview for hand tracking"></video>
									<div class="camera-overlay">
										<div class="camera-question">
											<h2 id="country-survey-title" aria-live="polite">{question.question}</h2>
											<p>Adjust the score with the slider or move your hand.</p>
										</div>
										<div class="camera-rating">
											<div class="rating">
												<label for="country-survey-score">Your score</label>
												<output for="country-survey-score">{score}<small> / 10</small></output>
											</div>
											<input id="country-survey-score" type="range" min="0" max="10" step="1" bind:value={score} aria-describedby="country-survey-title" style:--percent={score * 10 + '%'} />
											<div class="range-labels"><span>0 · Not at all</span><span>10 · A great deal</span></div>
										</div>
										<div class="camera-actions">
											<button class="secondary" onclick={useSlider}>Turn off camera</button>
											<button class="primary" onclick={saveAnswer}>Save answer
												<svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M2 10h15m-6-6 6 6-6 6" /></svg>
											</button>
										</div>
									</div>
									<span class="status" role="status">
										{#if hold}
											<svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke-width="2.5" aria-hidden="true">
												<circle stroke="#ffffff59" cx="10" cy="10" r="8" />
												<circle stroke="#83ecd1" cx="10" cy="10" r="8" pathLength="1" stroke-dasharray={`${hold} 1`} transform="rotate(-90 10 10)" />
											</svg>
										{/if}
										{status}
									</span>
								</div>
							<p class="hint">Move your hand up or down. Hold a thumbs-up for {HOLD_MS / 1000} s to save.</p>
							{:else}
								<h2 class="question" id="country-survey-title" aria-live="polite">{question.question}</h2>
								{#if error}<p class="error" role="alert">{error}</p>{/if}
								<div class="rating">
									<label for="country-survey-score">Your score</label>
									<output for="country-survey-score">{score}<small> / 10</small></output>
								</div>
								<input id="country-survey-score" type="range" min="0" max="10" step="1" bind:value={score} aria-describedby="country-survey-title" style:--percent={score * 10 + '%'} />
								<div class="range-labels"><span>0 · Not at all</span><span>10 · A great deal</span></div>
								<div class="actions">
									<button class="secondary" onclick={() => mode = 'hint'}>{@render cameraIcon()} Use camera</button>
									<button class="primary" onclick={saveAnswer}>Save answer
										<svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M2 10h15m-6-6 6 6-6 6" /></svg>
									</button>
								</div>
							{/if}
					</div>
				{/if}
			</div>
			<aside aria-label="Your answers">
				<h3>Your glyph</h3>
				<SurveyGlyph scores={answers} />
				<p class="caption">
					{#if !answers.length}Save an answer to add your first point.
					{:else}Higher scores sit farther from the center.{/if}
				</p>
				<span class="visually-hidden" role="status">{announcement}</span>
			</aside>
		</div>
	{/if}
</dialog>

<style>
	dialog {
		width: min(910px, calc(100vw - 36px)); max-width: none; max-height: calc(100svh - 28px);
		padding: 0; border: 0; border-radius: 24px; color: #17394a; background: white;
		font: 15px/1.45 Arial, Helvetica, sans-serif; box-shadow: 0 22px 90px #112f3f44;
	}
	dialog::backdrop { background: #122f40a1; backdrop-filter: blur(5px); }
	dialog.intro { width: min(706px, calc(100vw - 36px)); }
	h2, h3, p { margin: 0; }
	dialog button {
		display: inline-flex; align-items: center; justify-content: center; gap: 8px;
		border: none; padding: 0; background: none; cursor: pointer; color: inherit;
		font: 600 14px/1.3 Arial, sans-serif; transition: background .16s, color .16s;
	}
	dialog .close { position: absolute; right: 15px; top: 15px; width: 34px; height: 34px; border-radius: 50%; color: #56727f; z-index: 1; }
	.close svg { width: 19px; height: 19px; }
	.close:hover { background: #17394a0d; color: #17394a; }
	dialog .primary { min-height: 44px; padding: 10px 20px; background: #116f70; color: #fff; border-radius: 30px; }
	.primary:enabled:hover { background: #0b585a; }
	dialog .secondary { min-height: 40px; color: #43626e; font-weight: 500; }
	.secondary:hover { color: #087e84; text-decoration: underline; text-underline-offset: 4px; }
	.welcome { padding: 38px 36px 25px; text-align: center; }
	h2 { font: 400 34px/1.13 Georgia, 'Times New Roman', serif; letter-spacing: -.8px; }
	.welcome h2 { font-size: clamp(32px, 5.3svh, 42px); letter-spacing: -1.15px; }
	em { color: #087e84; }
	.subtitle { margin: 10px auto 24px; color: #516c77; }
	.start-actions { display: flex; justify-content: center; align-items: center; gap: 26px; margin-top: 25px; }
	.start-actions .primary { min-width: 164px; }
	.privacy { font-size: 12px; color: #617883; margin-top: 13px; }
	.survey-grid { display: grid; grid-template-columns: 1.12fr 1fr; min-height: min(520px, calc(100svh - 32px)); }
	.controls { display: flex; flex-direction: column; justify-content: center; padding: 32px clamp(26px, 4vw, 46px); min-width: 0; }
	.answer-panel { display: flex; flex-direction: column; }
	.eyebrow { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; font: bold 11px/1.4 Arial, sans-serif; letter-spacing: 1.4px; color: #4e6e79; text-transform: uppercase; }
	.eyebrow span { display: inline-flex; align-items: center; gap: 6px; color: var(--ink); }
	.eyebrow span::before { content: ''; width: 7px; height: 7px; border-radius: 50%; background: var(--color); }
	.question { margin: 16px 0 0; font-size: clamp(23px, 3.1vw, 29px); line-height: 1.25; min-height: 5em; text-wrap: pretty; letter-spacing: -.45px; }
	.camera-stage { position: relative; min-height: clamp(430px, 58svh, 570px); border-radius: 18px; background: #183746; overflow: hidden; isolation: isolate; }
	video { position: absolute; inset: 0; display: block; width: 100%; height: 100%; object-fit: cover; transform: scaleX(-1); }
	.camera-overlay { position: absolute; inset: 0; display: flex; flex-direction: column; justify-content: space-between; padding: clamp(22px, 4vw, 34px); color: #fff; background: linear-gradient(#102f40e8 0%, #102f4059 39%, #102f4030 56%, #102f40f2 100%); }
	.camera-question { max-width: 580px; }
	.camera-question h2 { margin: 10px 0 7px; font: 400 clamp(23px, 3vw, 32px)/1.18 Georgia, 'Times New Roman', serif; letter-spacing: -.55px; text-wrap: pretty; }
	.camera-question p { color: #e0edef; font-size: 13px; }
	.camera-rating { width: 100%; max-width: 590px; }
	.camera .rating { margin: 0 0 4px; color: #e8f2f3; }
	.camera .rating output { color: #fff; font-size: 42px; }
	.camera .rating small { color: #d4e3e5; }
	.camera input[type='range'] { background-image: linear-gradient(to right, var(--color) var(--percent), #ffffff66 var(--percent)); }
	.camera .range-labels { color: #e0edef; }
	.camera-actions { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-top: 10px; }
	.camera-actions .secondary { color: #e5f0f1; }
	.camera-actions .secondary:hover { color: #fff; }
	.status { position: absolute; left: 10px; bottom: 10px; display: inline-flex; align-items: center; gap: 7px; min-height: 30px; border-radius: 22px; color: #fff; background: #122f40dc; padding: 5px 11px; font: 13px/1.3 Arial, sans-serif; }
	.error { margin: 12px 0 0; color: #99411c; font-size: 13px; }
	.hint, .note, .caption, .range-labels { color: #566f7a; font-size: 13px; }
	.hint { margin-top: 10px; }
	.rating, .range-labels, .actions { display: flex; justify-content: space-between; align-items: center; }
	.rating { margin: 18px 0 6px; font-size: 15px; color: #486571; }
	.rating output { color: var(--ink); font: 400 44px/1 Georgia, serif; font-variant-numeric: tabular-nums; }
	.rating small { font: 16px/1 Arial, sans-serif; color: #58707a; }
	input[type='range'] {
		appearance: none; display: block; width: 100%; height: 26px; cursor: pointer; margin: 0;
		background: linear-gradient(to right, var(--color) var(--percent), #dfe8ea var(--percent)) center / 100% 5px no-repeat;
	}
	input[type='range']::-webkit-slider-thumb { appearance: none; width: 20px; height: 20px; border: 3px solid #fff; border-radius: 100%; background: var(--color); box-shadow: 0 0 0 1px var(--color), 0 2px 6px #25455726; }
	input[type='range']::-moz-range-thumb { width: 15px; height: 15px; border: 3px solid #fff; border-radius: 100%; background: var(--color); box-shadow: 0 0 0 1px var(--color); }
	.range-labels { margin-top: 4px; }
	.actions { margin-top: 38px; gap: 8px; }
	aside {
		display: flex; flex-direction: column; align-items: center; justify-content: center;
		background: radial-gradient(ellipse at center, #fbfefe 10%, #edf6f6); text-align: center;
		padding: 42px 18px 32px; gap: 16px; min-width: 0;
	}
	aside h3 { font: 400 26px/1.25 Georgia, serif; letter-spacing: -.35px; }
	aside :global(svg) { width: min(100%, 375px); }
	.visually-hidden { position: absolute; clip-path: inset(50%); width: 1px; height: 1px; overflow: hidden; }
	.results .eyebrow { color: #177f73; }
	.results h2 { margin: 10px 0 5px; font-size: clamp(28px, 3.5vw, 34px); }
	.summary { color: #526e78; font-size: 14px; }
	.matches { margin: 18px 0 14px; }
	dialog .match { display: grid; grid-template-columns: 60px minmax(0,1fr) 20px; gap: 14px; width: 100%; padding: 8px 6px; text-align: left; border-top: 1px solid #dfeaec; color: #58707a; font: 13px/1.35 Arial, sans-serif; }
	.match:hover { background: #f3f9f9; }
	.match strong { display: block; margin-bottom: 3px; color: #17394a; font: 400 20px/1.15 Georgia, serif; }
	.match:last-child { border-bottom: 1px solid #dfeaec; }
	dl { margin: 18px 0 0; }
	dl div { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 17px; border-top: 1px solid #dfeaec; padding: 10px 0; }
	dt { font: 13px/1.45 Arial, sans-serif; color: #365361; }
	dd { margin: 0; font: bold 14px/1.3 Arial, sans-serif; }
	.result-actions { display: flex; justify-content: space-between; gap: 12px; }
	.results .secondary { margin-top: 10px; text-decoration: underline; text-underline-offset: 4px; }
	@media (max-width: 830px) {
		.controls { padding: 30px 24px; }
		aside { padding: 42px 10px 32px; }
		dialog .primary { padding: 10px 16px; }
		.eyebrow { letter-spacing: 1px; }
	}
	@media (max-height: 680px) {
		.controls { padding-block: 20px; }
		.welcome { padding-block: 26px 18px; }
		.start-actions { margin-top: 18px; }
		.camera-stage { min-height: 400px; }
		aside { gap: 10px; padding-block: 28px 20px; }
	}
	@media (max-width: 650px) {
		.survey-grid { grid-template-columns: 1fr; }
		.welcome { padding-inline: 14px; }
		.start-actions, .actions { flex-wrap: wrap; gap: 8px 16px; }
		.controls { padding: 42px 20px 24px; }
		aside { padding: 22px; }
		.camera-stage { min-height: 470px; }
		.camera-overlay { padding: 20px; }
		.camera-actions { align-items: stretch; flex-direction: column-reverse; }
		.camera-actions button { width: 100%; }
	}
</style>
