export type Landmark = { x: number; y: number };
export const HOLD_MS = 800;

function isThumbsUp(hand: Landmark[]) {
	const curled = [[8, 6], [12, 10], [16, 14], [20, 18]]
		.filter(([tip, pip]) => hand[tip].y > hand[pip].y).length;
	return curled >= 3 && hand[4].y < hand[0].y - 0.05;
}

type Reading =
	| { kind: 'no-hand' | 'release' | 'save' }
	| { kind: 'move'; step: -1 | 0 | 1 }
	| { kind: 'hold'; progress: number };

// One tracker per camera session. A missing frame interrupts a hold, but it
// cannot turn a sustained thumbs-up into an answer to the next question.
export function createGestureInput() {
	let previousY: number | null = null;
	let smoothY: number | null = null;
	let lastStep = -Infinity;
	let holdStart: number | null = null;
	let releaseNeeded = false;

	function resetMotion() {
		previousY = smoothY = holdStart = null;
	}

	function saved() {
		resetMotion();
		releaseNeeded = true;
	}

	function read(hand: Landmark[] | undefined, now: number): Reading {
		if (!hand || hand.length < 21) {
			resetMotion();
			return { kind: 'no-hand' };
		}
		if (isThumbsUp(hand)) {
			if (releaseNeeded) return { kind: 'release' };
			holdStart ??= now;
			const progress = (now - holdStart) / HOLD_MS;
			if (progress >= 1) {
				saved();
				return { kind: 'save' };
			}
			return { kind: 'hold', progress };
		}
		if (holdStart !== null) resetMotion();
		releaseNeeded = false;
		smoothY = smoothY === null ? hand[0].y : smoothY * 0.8 + hand[0].y * 0.2;
		previousY ??= smoothY;
		const delta = smoothY - previousY;
		if (Math.abs(delta) > 0.018 && now - lastStep > 180) {
			lastStep = now;
			previousY = smoothY;
			return { kind: 'move', step: delta < 0 ? 1 : -1 };
		}
		return { kind: 'move', step: 0 };
	}

	return { read, saved };
}
