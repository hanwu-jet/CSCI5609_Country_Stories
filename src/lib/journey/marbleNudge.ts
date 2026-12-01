export type NudgePoint = { x: number; y: number; time: number };
type NudgeMarble = { id: string; x: number; y: number; r: number; fx?: number | null; fy?: number | null };
export type MarbleImpulse = { id: string; vx: number; vy: number };

export const NUDGE_COOLDOWN = 240;
export const MAX_NUDGE_SPEED = 9.5;

/** A short mouse brush transfers momentum locally; a resting pointer exerts no force. */
export function marbleNudges(
	nodes: readonly NudgeMarble[],
	previous: NudgePoint,
	current: NudgePoint,
	lastNudged: ReadonlyMap<string, number>
): MarbleImpulse[] {
	if (![previous.x, previous.y, previous.time, current.x, current.y, current.time].every(Number.isFinite)) return [];
	const dx = current.x - previous.x;
	const dy = current.y - previous.y;
	const distance = Math.hypot(dx, dy);
	const elapsed = current.time - previous.time;
	// Do not connect a new entry or movement after a pause into an artificial sweep.
	if (distance < 0.8 || elapsed <= 0 || elapsed > 160) return [];
	const directionX = dx / distance;
	const directionY = dy / distance;
	const strength = 6.5 + Math.min(distance / 14, 1) * (MAX_NUDGE_SPEED - 6.5);
	return nodes
		.filter((node) => node.fx == null && node.fy == null && current.time - (lastNudged.get(node.id) ?? -Infinity) >= NUDGE_COOLDOWN)
		.map((node) => ({ node, distance: Math.hypot(node.x - current.x, node.y - current.y), reach: node.r + 8 }))
		.filter(({ distance, reach }) => Number.isFinite(distance) && reach > 0 && distance < reach)
		.sort((a, b) => a.distance / a.reach - b.distance / b.reach || a.node.id.localeCompare(b.node.id))
		.slice(0, 3)
		.map(({ node, distance, reach }) => {
			const impulse = strength * (0.6 + 0.4 * (1 - distance / reach));
			return { id: node.id, vx: directionX * impulse, vy: directionY * impulse };
		});
}
