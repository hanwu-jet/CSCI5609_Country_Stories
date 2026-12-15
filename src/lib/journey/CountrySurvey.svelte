<script lang="ts">
	import { onDestroy } from 'svelte';
	import type { Country, ExplorerData, Profile } from '../explorer/types';
	import SurveyGlyph from './SurveyGlyph.svelte';

	type Landmark = { x: number; y: number };
	type HandResults = { multiHandLandmarks?: Landmark[][] };
	type HandsInstance = {
		setOptions: (options: Record<string, unknown>) => void;
		onResults: (callback: (results: HandResults) => void) => void;
		send: (input: { image: HTMLVideoElement }) => Promise<void>;
		close: () => Promise<void>;
	};
	type HandsConstructor = new (options: { locateFile: (file: string) => string }) => HandsInstance;

	let { open = $bindable(false), data = null, onselect }: { open?: boolean; data?: ExplorerData | null; onselect?: (whrName: string) => void } = $props();
	let dialog: HTMLDialogElement;
	let video: HTMLVideoElement;
	let score = $state(5);
	let questionIndex = $state(0);
	let answers = $state<number[]>([]);
	let completed = $state(false);
	let cameraReady = $state(false);
	let recording = $state(false);
	let detecting = $state(false);
	let status = $state('Allow camera access to answer with your hand.');
	let error = $state('');
	let stream: MediaStream | null = null;
	let recorder: MediaRecorder | null = null;
	let hands: HandsInstance | null = null;
	let animationFrame = 0;
	let lastHandY: number | null = null;
	let smoothedHandY: number | null = null;
	let lastAdjustment = 0;
	let thumbsUpSince: number | null = null;
	let saveArmed = true;
	let lastSaved = 0;
	let scriptPromise: Promise<void> | null = null;
	const questions = [
		'How important is it to you to have people you can count on in times of trouble?',
		'How important is it to you to have the freedom to choose what you do with your life?',
		'How important is it to you to give to others, such as donating to charity?',
		'How important is it to you to live in a country where government and business are free of corruption?',
		'How important is it to you to be healthy enough to do the things people your age normally can?'
	];
	const factors: { key: keyof Profile; label: string; color: string }[] = [
		{ key: 'c_social', label: 'Social support', color: '#16A18F' },
		{ key: 'c_freedom', label: 'Freedom', color: '#D99A1E' },
		{ key: 'c_generosity', label: 'Generosity', color: '#EB6834' },
		{ key: 'c_trust', label: 'Low corruption', color: '#8A79BD' },
		{ key: 'c_health', label: 'Healthy life', color: '#7BBF35' }
	];
	let maxima = $derived(factors.map((factor) => Math.max(0, ...(data?.countries.map((country) => country.avg?.[factor.key] ?? 0) ?? [0]))));
	let surveyValues = $derived(answers.map((answer, index) => (maxima[index] ?? 0) * answer / 10));
	let recommendations = $derived.by(() => {
		if (!data || !completed || answers.length !== factors.length) return [] as { country: Country; values: (number | null)[]; distance: number }[];
		return data.countries.map((country) => {
			const values = factors.map((factor) => country.avg?.[factor.key] ?? null);
			const normalized = values
				.map((value, index) => value == null || maxima[index] <= 0 ? null : value / maxima[index])
				.filter((value): value is number => value != null);
			if (normalized.length !== factors.length) return null;
			const distance = Math.sqrt(normalized.reduce((sum: number, value, index) => sum + (value - answers[index] / 10) ** 2, 0) / factors.length);
			return { country, values, distance };
		}).filter((match): match is { country: Country; values: (number | null)[]; distance: number } => match !== null)
			.sort((a, b) => a.distance - b.distance || a.country.name.localeCompare(b.country.name))
			.slice(0, 3);
	});

	const HANDS_SCRIPT = 'https://cdn.jsdelivr.net/npm/@mediapipe/hands/hands.js';
	const HANDS_ASSETS = 'https://cdn.jsdelivr.net/npm/@mediapipe/hands/';

	function loadHandsScript() {
		if (scriptPromise) return scriptPromise;
		if ((window as Window & { Hands?: HandsConstructor }).Hands) return Promise.resolve();
		scriptPromise = new Promise((resolve, reject) => {
			const script = document.createElement('script');
			script.src = HANDS_SCRIPT;
			script.async = true;
			script.onload = () => resolve();
			script.onerror = () => reject(new Error('The hand-tracking model could not be loaded.'));
			document.head.appendChild(script);
		});
		return scriptPromise;
	}

	function isThumbsUp(hand: Landmark[]) {
		const curledFingers = [[8, 6], [12, 10], [16, 14], [20, 18]]
			.filter(([tip, pip]) => (hand[tip]?.y ?? 0) > (hand[pip]?.y ?? 0)).length;
		const thumbRaised = (hand[4]?.y ?? 1) < (hand[0]?.y ?? 0) - 0.05;
		return curledFingers >= 3 && thumbRaised;
	}

	function saveAnswer() {
		if (completed) {
			closeSurvey();
			return;
		}
		answers = [...answers, Number(score)];
		if (questionIndex === questions.length - 1) {
			completed = true;
			status = 'All four answers saved.';
			return;
		}
		questionIndex += 1;
		score = 5;
		lastHandY = null;
		smoothedHandY = null;
		status = 'Answer saved. Release the thumbs-up, then raise or lower your hand for the next question.';
	}

	function updateFromHand(results: HandResults) {
		const hand = results.multiHandLandmarks?.[0];
		if (!hand) {
			lastHandY = null;
			thumbsUpSince = null;
			saveArmed = true;
			return;
		}
		if (completed) return;
		const thumbsUp = isThumbsUp(hand);
		const now = performance.now();
		if (thumbsUp) {
			if (!saveArmed) {
				status = 'Answer saved. Release the thumbs-up before continuing.';
				return;
			}
			thumbsUpSince ??= now;
			if (now - thumbsUpSince >= 800 && now - lastSaved > 1200) {
				lastSaved = now;
				saveArmed = false;
				thumbsUpSince = null;
				saveAnswer();
			} else {
				status = 'Hold thumbs-up to save…';
			}
			return;
		}
		thumbsUpSince = null;
		saveArmed = true;
		const handY = hand[0]?.y ?? 0.5;
		smoothedHandY = smoothedHandY === null ? handY : smoothedHandY * 0.8 + handY * 0.2;
		if (lastHandY === null) {
			lastHandY = smoothedHandY;
			status = 'Raise or lower your hand to move the slider.';
			return;
		}
		const delta = smoothedHandY - lastHandY;
		if (Math.abs(delta) > 0.018 && now - lastAdjustment > 180) {
			const direction = delta < 0 ? 1 : -1;
			score = Math.max(0, Math.min(10, score + direction));
			lastAdjustment = now;
			status = direction > 0 ? 'Hand raised · slider moved up.' : 'Hand lowered · slider moved down.';
			lastHandY = smoothedHandY;
		}
	}

	async function detect() {
		if (!video || !hands || !cameraReady) return;
		if (!detecting && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
			detecting = true;
			try {
				await hands.send({ image: video });
			} catch {
				status = 'Hand tracking paused. The slider still works manually.';
			} finally {
				detecting = false;
			}
		}
		animationFrame = requestAnimationFrame(detect);
	}

	async function startCamera() {
		if (stream) return;
		error = '';
		try {
			if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera access is not available in this browser.');
			stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
			video.srcObject = stream;
			await video.play();
			cameraReady = true;
			status = 'Starting hand tracking…';

			if (typeof MediaRecorder !== 'undefined') {
				recorder = new MediaRecorder(stream);
				recorder.start();
				recording = true;
			}

			await loadHandsScript();
			const Hands = (window as Window & { Hands?: HandsConstructor }).Hands;
			if (!Hands) throw new Error('Hand tracking is not available right now.');
			hands = new Hands({ locateFile: (file) => `${HANDS_ASSETS}${file}` });
			hands.setOptions({ maxNumHands: 1, modelComplexity: 0, minDetectionConfidence: 0.65, minTrackingConfidence: 0.6 });
			hands.onResults(updateFromHand);
			animationFrame = requestAnimationFrame(detect);
		} catch (cause) {
			const errorName = cause && typeof cause === 'object' && 'name' in cause ? String(cause.name) : '';
			error = errorName === 'NotAllowedError'
				? 'Camera permission was blocked. Allow camera access for this site, then close and reopen the survey. Camera access also requires localhost or HTTPS.'
				: errorName === 'NotFoundError'
					? 'No camera was found on this device.'
					: cause instanceof Error ? cause.message : 'Camera access was not available.';
			status = 'Use the slider below to answer manually.';
			stopCamera();
		}
	}

	function stopCamera() {
		if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(animationFrame);
		animationFrame = 0;
		if (recorder?.state === 'recording') recorder.stop();
		recorder = null;
		recording = false;
		stream?.getTracks().forEach((track) => track.stop());
		stream = null;
		cameraReady = false;
		hands?.close().catch(() => {});
		hands = null;
		lastHandY = null;
		smoothedHandY = null;
	}

	function closeSurvey() {
		if (dialog?.open) dialog.close();
		open = false;
		stopCamera();
	}

	function resetSurvey() {
		questionIndex = 0;
		answers = [];
		completed = false;
		score = 5;
		lastHandY = null;
		smoothedHandY = null;
		saveArmed = true;
		thumbsUpSince = null;
		status = 'Raise or lower your hand to answer the first question.';
	}

	function selectRecommendation(whrName: string) {
		onselect?.(whrName);
		closeSurvey();
	}

	$effect(() => {
		if (open && dialog && !dialog.open) {
			dialog.showModal();
			startCamera();
		} else if (!open && dialog?.open) {
			closeSurvey();
		}
	});

	onDestroy(stopCamera);
</script>

<dialog bind:this={dialog} onclose={() => { open = false; stopCamera(); }} aria-labelledby="country-survey-title">
	<div class="survey-top">
		<div><p class="eyebrow">CAMERA SURVEY · {completed ? 'COMPLETE' : `QUESTION ${questionIndex + 1} OF ${questions.length}`}</p><h2 id="country-survey-title">Country happiness factors</h2></div>
		<button class="close" aria-label="Close country survey" onclick={closeSurvey}>×</button>
	</div>
	<div class="survey-grid">
		<div class="camera-card">
			<video bind:this={video} autoplay muted playsinline aria-label="Camera preview for hand tracking"></video>
			{#if !cameraReady}<div class="camera-placeholder"><span aria-hidden="true">◌</span><p>Camera preview will appear here.</p></div>{/if}
			{#if recording}<span class="recording"><i></i> Recording</span>{/if}
		</div>
		<div class="survey-controls">
			{#if completed}
				<p class="prompt">Your four answers are saved for this session.</p>
				<div class="results-grid">
					<div class="result-glyph">
						<h3>Your fingerprint</h3>
						<SurveyGlyph values={surveyValues} {maxima} ariaLabel="Your survey factor fingerprint" />
						<p>Longer spokes represent stronger contributions in your answers.</p>
					</div>
					<div class="recommendations">
						<h3>Similar country fingerprints</h3>
						{#each recommendations as recommendation, index (recommendation.country.whrName)}
							<button class="recommendation" onclick={() => selectRecommendation(recommendation.country.whrName)} aria-label={`Select ${recommendation.country.name}`}>
								<div><strong>{index + 1}. {recommendation.country.name}</strong><span>{Math.round((1 - recommendation.distance) * 100)}% factor match</span></div>
								<SurveyGlyph values={recommendation.values} {maxima} ariaLabel={`${recommendation.country.name} factor fingerprint`} />
							</button>
						{:else}
							<p class="empty-results">Country factor data is unavailable for this answer set.</p>
						{/each}
					</div>
				</div>
				<p class="matching-note">Matches compare the shape of your four answers with each country’s normalized World Happiness Report factor profile. They are similarity clues, not predictions about individual happiness.</p>
				<div class="answer-summary">{#each questions as question, index}<div><span>{question}</span><strong>{answers[index]} / 10</strong></div>{/each}</div>
				<button class="finish" onclick={resetSurvey}>Take it again</button>
			{:else}
				<p class="question">{questions[questionIndex]}</p>
				<p class="prompt">Raise your hand to move toward 10. Lower it to move toward 0. Hold a thumbs-up to save this answer.</p>
				<div class="score-display" aria-live="polite"><strong>{score}</strong><span>/ 10</span></div>
				<label for="country-survey-score">Your answer</label>
				<input id="country-survey-score" type="range" min="0" max="10" step="1" bind:value={score} />
				<div class="range-labels"><span>Not at all</span><span>A great deal</span></div>
				<p class="status" aria-live="polite">{status}</p>
				{#if error}<p class="error" role="alert">{error}</p>{/if}
				<button class="finish" onclick={saveAnswer}>Save manually</button>
			{/if}
		</div>
	</div>
	{#if !completed}<div class="instructions"><strong>How to answer</strong><ol><li>Keep one hand visible in the camera preview.</li><li>Raise or lower your open hand to adjust the 0–10 slider.</li><li>Hold a thumbs-up for a moment to save and continue.</li><li>Release the thumbs-up before answering the next question.</li></ol></div>{/if}
	<p class="privacy">The recording stays in this browser session and is discarded when you close the survey.</p>
</dialog>

<style>
	dialog { width: min(760px, calc(100% - 28px)); border: 0; border-radius: 20px; padding: 0; color: #173847; box-shadow: 0 24px 80px #15334445; }
	dialog::backdrop { background: #0c273b99; backdrop-filter: blur(4px); }
	.survey-top { display: flex; justify-content: space-between; gap: 20px; padding: 25px 28px 18px; border-bottom: 1px solid #dfeaec; }
	.eyebrow { margin: 0 0 7px; color: #177f73; font: 700 11px/1.2 Arial, sans-serif; letter-spacing: 1.4px; }
	h2 { margin: 0; font: normal 31px/1.1 Georgia, serif; }
	.close { border: 0; background: transparent; color: #668492; font-size: 30px; line-height: 1; cursor: pointer; }
	.survey-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; padding: 24px 28px 18px; }
	.camera-card { position: relative; min-height: 260px; overflow: hidden; border-radius: 14px; background: #102c3a; }
	video { display: block; width: 100%; height: 100%; min-height: 260px; object-fit: cover; transform: scaleX(-1); }
	.camera-placeholder { position: absolute; inset: 0; display: grid; place-content: center; gap: 8px; padding: 20px; text-align: center; color: #c4dce2; }
	.camera-placeholder span { font-size: 40px; }
	.camera-placeholder p { margin: 0; font: 14px/1.4 Arial, sans-serif; }
	.recording { position: absolute; top: 12px; left: 12px; display: flex; align-items: center; gap: 7px; padding: 6px 9px; border-radius: 20px; background: #102c3acc; color: #fff; font: 700 11px Arial, sans-serif; }
	.recording i { width: 8px; height: 8px; border-radius: 50%; background: #f07d70; }
	.survey-controls { display: flex; flex-direction: column; justify-content: center; }
	.prompt { margin: 0 0 22px; color: #58737d; font: 16px/1.5 Arial, sans-serif; }
	.score-display { display: flex; align-items: baseline; gap: 7px; margin-bottom: 20px; color: #177f73; }
	.score-display strong { font: 700 64px/1 Georgia, serif; }
	.score-display span { color: #78919a; font: 18px Arial, sans-serif; }
	.question { margin: 0 0 13px; color: #173847; font: 700 21px/1.3 Georgia, serif; }
	label { margin-bottom: 9px; color: #52717c; font: 700 12px Arial, sans-serif; text-transform: uppercase; letter-spacing: .8px; }
	input[type='range'] { width: 100%; accent-color: #177f73; cursor: pointer; }
	.range-labels { display: flex; justify-content: space-between; color: #8299a1; font: 12px Arial, sans-serif; }
	.status { min-height: 42px; margin: 22px 0 0; color: #53747e; font: 13px/1.5 Arial, sans-serif; }
	.error { margin: 0; color: #a74f45; font: 12px/1.4 Arial, sans-serif; }
	.finish { align-self: flex-start; margin-top: 18px; border: 0; border-radius: 7px; padding: 11px 16px; background: #177f73; color: #fff; font: 700 13px Arial, sans-serif; cursor: pointer; }
	.instructions { margin: 0 28px 18px; border-radius: 10px; padding: 13px 16px; background: #eef6f5; color: #52717c; font: 12px/1.5 Arial, sans-serif; }
	.instructions strong { color: #177f73; }
	.instructions ol { margin: 6px 0 0; padding-left: 18px; }
	.answer-summary { display: grid; gap: 8px; max-height: 230px; overflow: auto; }
	.answer-summary div { display: flex; justify-content: space-between; gap: 12px; border-bottom: 1px solid #e1ecec; padding: 8px 0; color: #58737d; font: 12px/1.35 Arial, sans-serif; }
	.answer-summary strong { flex: 0 0 auto; color: #177f73; }
	.results-grid { display: grid; grid-template-columns: 150px minmax(0, 1fr); gap: 18px; margin: 4px 0 13px; }
	.result-glyph { display: flex; flex-direction: column; align-items: center; text-align: center; }
	.result-glyph h3, .recommendations h3 { margin: 0 0 8px; color: #173847; font: 700 14px/1.3 Arial, sans-serif; }
	.result-glyph p { margin: 5px 0 0; color: #8299a1; font: 10px/1.35 Arial, sans-serif; }
	.recommendations { min-width: 0; }
	.recommendation { display: grid; grid-template-columns: minmax(0, 1fr) 67px; align-items: center; width: 100%; gap: 8px; border: 0; border-top: 1px solid #e1ecec; padding: 6px 0; background: transparent; color: inherit; text-align: left; cursor: pointer; }
	.recommendation:hover { background: #f0f8f6; }
	.recommendation div { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
	.recommendation strong { overflow: hidden; color: #315b68; font: 700 12px/1.3 Arial, sans-serif; text-overflow: ellipsis; white-space: nowrap; }
	.recommendation span { color: #8299a1; font: 10px Arial, sans-serif; }
	.recommendation :global(svg) { width: 67px; }
	.empty-results, .matching-note { color: #718891; font: 11px/1.45 Arial, sans-serif; }
	.matching-note { margin: 0 0 12px; }
	.privacy { margin: 0; padding: 0 28px 22px; color: #8aa0a7; font: 11px/1.4 Arial, sans-serif; }
	@media (max-width: 650px) { .survey-grid { grid-template-columns: 1fr; padding: 18px; } .survey-top { padding: 20px 18px 15px; } .privacy { padding: 0 18px 18px; } .camera-card, video { min-height: 210px; } h2 { font-size: 26px; } .results-grid { grid-template-columns: 1fr; } .result-glyph { align-items: flex-start; text-align: left; } }
</style>
