export type NudgePoint = { x: number; y: number; time: number };
type NudgeMarble = {
	id: string; x: number; y: number; r: number;
	fx?: number | null; fy?: number | null; vx?: number; vy?: number;
};
export type MarbleImpulse = { id: string; vx: number; vy: number };

export const NUDGE_COOLDOWN = 175;
export const MAX_NUDGE_SPEED = 9.5;
export const BRUSH_DECAY = 0.16;

/** Test the whole pointer segment, including the two rounded ends. All distances
 * are in the SVG's coordinates, so a fast sweep cannot skip a row of marbles. */
export function marbleNudges(
	nodes: readonly NudgeMarble[],
	previous: NudgePoint,
	current: NudgePoint,
	lastNudged: ReadonlyMap<string, number>
): MarbleImpulse[] {
	const dx = current.x - previous.x;
	const dy = current.y - previous.y;
	const distance = Math.hypot(dx, dy);
	const elapsed = current.time - previous.time;
	if (!Number.isFinite(distance + elapsed) || distance < 0.5 || elapsed <= 0 || elapsed > 160) return [];

	const ux = dx / distance;
	const uy = dy / distance;
	const speed = distance / Math.max(elapsed, 5);
	// Keep precise aiming nearly still. Larger, quicker strokes have a wider wake.
	const gain = Math.min(1, Math.max(0, (speed - 0.035) / 1.15));
	if (!gain) return [];
	const radius = 4 + 8 * gain;
	const strength = MAX_NUDGE_SPEED * (1 - (1 - gain) ** 2);
	const impulses: MarbleImpulse[] = [];
	for (const node of nodes) {
		if (node.fx != null || node.fy != null || current.time - (lastNudged.get(node.id) ?? -Infinity) < NUDGE_COOLDOWN) continue;
		const x = node.x - previous.x;
		const y = node.y - previous.y;
		const along = x * ux + y * uy;
		const across = y * ux - x * uy;
		const reach = node.r + radius;
		const endGap = Math.max(0, -along, along - distance);
		if (across * across + endGap * endGap >= reach * reach) continue;

		// Center hits travel with the cursor. Glancing hits split to either side
		// of its path, even when several countries were crossed in one frame.
		const offset = across / reach;
		const side = Math.sin(offset * 1.35);
		const forward = Math.cos(offset * 1.35);
		const impulse = strength * (1 - 0.78 * offset * offset);
		impulses.push({ id: node.id, vx: (ux * forward - uy * side) * impulse, vy: (uy * forward + ux * side) * impulse });
	}
	return impulses;
}

export function pushMarble(node: NudgeMarble, impulse: MarbleImpulse) {
	const vx = (node.vx ?? 0) + impulse.vx;
	const vy = (node.vy ?? 0) + impulse.vy;
	const scale = Math.min(1, MAX_NUDGE_SPEED / Math.hypot(vx, vy));
	node.vx = vx * scale;
	node.vy = vy * scale;
}

/** A weak spring returns a brush to the layout that existed before it,
 * including any earlier manual rearrangements. D3 handles contact between disks. */
export function brushSpring(nodes: readonly NudgeMarble[]) {
	const resting = nodes.map(node => ({ node, x: node.x, y: node.y }));
	return () => {
		for (const { node, x, y } of resting) {
			node.vx = (node.vx ?? 0) + (x - node.x) * 0.038;
			node.vy = (node.vy ?? 0) + (y - node.y) * 0.038;
		}
	};
}
