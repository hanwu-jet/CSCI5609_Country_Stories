import type { Landmark } from './gestureInput';

type HandsInstance = {
	setOptions: (options: Record<string, unknown>) => void;
	onResults: (callback: (results: { multiHandLandmarks?: Landmark[][] }) => void) => void;
	send: (input: { image: HTMLVideoElement }) => Promise<void>;
	close: () => Promise<void>;
};
type HandsConstructor = new (options: { locateFile: (file: string) => string }) => HandsInstance;
const assets = 'https://cdn.jsdelivr.net/npm/@mediapipe/hands/';
let scriptPromise: Promise<void> | undefined;

async function loadHands() {
	const host = window as Window & { Hands?: HandsConstructor };
	if (!host.Hands) {
		scriptPromise ??= new Promise((resolve, reject) => {
			const script = document.createElement('script');
			script.src = assets + 'hands.js';
			script.async = true;
			script.onload = () => resolve();
			script.onerror = () => {
				scriptPromise = undefined;
				script.remove();
				reject(new Error('Hand tracking could not load. Check your connection.'));
			};
			document.head.appendChild(script);
		});
		await scriptPromise;
	}
	if (!host.Hands) throw new Error('Hand tracking is unavailable.');
	return host.Hands;
}

type CameraEvents = {
	preview: () => Promise<HTMLVideoElement>;
	onHand: (landmarks: Landmark[] | undefined) => void;
	onError: (message: string) => void;
};

// Called only by the Start camera button. Each attempt owns its stream, even
// when a permission prompt resolves after the dialog was closed or reopened.
export function startHandCamera({ preview, onHand, onError }: CameraEvents) {
	let stopped = false;
	let frame = 0;
	let stream: MediaStream | undefined;
	let video: HTMLVideoElement | undefined;
	let hands: HandsInstance | undefined;

	function stop() {
		stopped = true;
		if (frame) cancelAnimationFrame(frame);
		stream?.getTracks().forEach(track => track.stop());
		if (video) video.srcObject = null;
		hands?.close().catch(() => {});
		stream = undefined;
		video = undefined;
		hands = undefined;
	}

	function fail(message: string) {
		if (stopped) return;
		stop();
		onError(message);
	}

	async function detect() {
		if (stopped || !hands || !video) return;
		try {
			if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) await hands.send({ image: video });
			if (!stopped) frame = requestAnimationFrame(detect);
		} catch {
			fail('Hand tracking stopped. You can continue with the slider.');
		}
	}

	async function begin() {
		if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser needs a secure connection to use the camera.');
		stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
		if (stopped) return stop();
		stream.getVideoTracks()[0]?.addEventListener('ended', () => fail('The camera disconnected.'), { once: true });
		video = await preview();
		if (stopped) return;
		video.srcObject = stream;
		await video.play();
		if (stopped) return;
		const Hands = await loadHands();
		if (stopped) return;
		hands = new Hands({ locateFile: (file) => assets + file });
		hands.setOptions({ maxNumHands: 1, modelComplexity: 0, minDetectionConfidence: 0.65, minTrackingConfidence: 0.6 });
		hands.onResults(results => {
			if (!stopped) onHand(results.multiHandLandmarks?.[0]);
		});
		frame = requestAnimationFrame(detect);
	}

	begin().catch(cause => {
		if (cause?.name === 'NotAllowedError') fail('Camera access was blocked. Use the slider or allow access and try again.');
		else if (cause?.name === 'NotFoundError') fail('No camera was found. You can answer with the slider.');
		else if (cause?.name === 'NotReadableError') fail('The camera may be in use. You can answer with the slider.');
		else fail(cause instanceof Error ? cause.message : 'Camera access was unavailable.');
	});
	return stop;
}
