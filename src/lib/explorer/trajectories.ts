import type { Country, ExplorerData, Point } from './types';

export const COMPARE_COLORS = ['#087F8C', '#4764D7', '#BC642D', '#8C57AF', '#648523', '#BD476B'];
export const CLUSTER_COLORS = ['#466DD1', '#8B6CB7', '#168F8B', '#729A32'];

export type TrajectoryPoint = { year: number; gdp: number; happiness: number; gdpChange: number; happinessChange: number };
export type Trajectory = {
	country: Country;
	points: (TrajectoryPoint | null)[];
	complete: boolean;
	hasBaseline: boolean;
};
export type TrajectoryCluster = {
	id: string;
	label: string;
	color: string;
	members: Trajectory[];
	centroid: TrajectoryPoint[];
	windows: { year: number; growth: number; change: number; lower: number; upper: number }[];
	medianGdp: number;
	medianHappiness: number;
	happinessIqr: [number, number];
	gdpIqr: [number, number];
};
export type TrajectoryModel = {
	years: number[];
	trajectories: Trajectory[];
	clusters: TrajectoryCluster[];
	membership: Map<string, string>;
	excludedCount: number;
	groupedCount: number;
};

const valid = (p: Point | undefined): p is Point & { gdp: number } =>
	!!p && p.gdp != null && Number.isFinite(p.gdp) && p.gdp > 0 && Number.isFinite(p.ladder);
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / (values.length || 1);
const distance = (a: number[], b: number[]) => a.reduce((sum, v, i) => sum + (v - b[i]) ** 2, 0);
function quantile(values: number[], p: number): number {
	const sorted = [...values].sort((a, b) => a - b);
	if (!sorted.length) return 0;
	const pos = (sorted.length - 1) * p;
	const lo = Math.floor(pos);
	return sorted[lo] + (sorted[Math.ceil(pos)] - sorted[lo]) * (pos - lo);
}

/** Seeded k-means++ with 32 starts; retain the lowest squared error. */
function kmeans(features: number[][], requestedK: number): number[] {
	if (!features.length) return [];
	const k = Math.min(requestedK, features.length);
	let best: number[] = [];
	let bestError = Infinity;
	for (let start = 0; start < 32; start++) {
		let seed = 5609 + start * 1009;
		const random = () => {
			seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
			return seed / 4294967296;
		};
		const centers = [[...features[Math.floor(random() * features.length)]]];
		while (centers.length < k) {
			const distances = features.map((f) => Math.min(...centers.map((c) => distance(f, c))));
			let target = random() * distances.reduce((sum, d) => sum + d, 0);
			let choice = distances.length - 1;
			for (let i = 0; i < distances.length; i++) {
				target -= distances[i];
				if (target <= 0) { choice = i; break; }
			}
			centers.push([...features[choice]]);
		}
		let assignment = features.map(() => -1);
		for (let iteration = 0; iteration < 100; iteration++) {
			const next = features.map((f) => {
				let winner = 0;
				for (let j = 1; j < centers.length; j++) {
					if (distance(f, centers[j]) < distance(f, centers[winner])) winner = j;
				}
				return winner;
			});
			const stable = next.every((a, i) => a === assignment[i]);
			assignment = next;
			if (stable) break;
			for (let j = 0; j < k; j++) {
				const members = features.filter((_, i) => assignment[i] === j);
				if (members.length) centers[j] = features[0].map((_, col) => mean(members.map((m) => m[col])));
			}
		}
		const error = features.reduce((sum, f, i) => sum + distance(f, centers[assignment[i]]), 0);
		if (error < bestError) { bestError = error; best = assignment; }
	}
	return best;
}

const cache = new WeakMap<ExplorerData, TrajectoryModel>();

/**
 * Group whole observed trajectories, not just start/end outcomes.
 * Both channels are baseline-relative, then divided by their pooled SD so
 * GDP and happiness have equal weight. Every observed survey window has
 * equal weight. No values are imputed and no missing country is assigned.
 */
export function buildTrajectoryModel(data: ExplorerData): TrajectoryModel {
	const cached = cache.get(data);
	if (cached) return cached;
	const years = [...data.years].sort((a, b) => a - b);
	const trajectories: Trajectory[] = [...data.countries]
		.sort((a, b) => a.whrName.localeCompare(b.whrName, 'en'))
		.map((country) => {
			const byYear = new Map(country.series.map((p) => [p.y, p]));
			const baseline = byYear.get(years[0]);
			const hasBaseline = valid(baseline);
			const points = years.map((year): TrajectoryPoint | null => {
				const p = byYear.get(year);
				if (!valid(p)) return null;
				return {
					year, gdp: p.gdp, happiness: p.ladder,
					gdpChange: hasBaseline ? (p.gdp / baseline.gdp - 1) * 100 : NaN,
					happinessChange: hasBaseline ? p.ladder - baseline.ladder : NaN
				};
			});
			return { country, points, hasBaseline, complete: years.length >= 2 && points.every((p) => p !== null) };
		});
	const eligible = trajectories.filter((t) => t.complete);
	const channels = eligible.map((t) => t.points.flatMap((p) => [Math.log1p(p!.gdpChange / 100), p!.happinessChange]));
	const pooled = [0, 1].map((channel) => channels.flatMap((f) => f.filter((_, i) => i % 2 === channel)));
	const spread = pooled.map((values) => {
		const m = mean(values);
		return Math.sqrt(mean(values.map((v) => (v - m) ** 2))) || 1;
	});
	const features = channels.map((values) => values.map((v, i) => v / spread[i % 2]));
	const assignments = kmeans(features, 4);
	const groups = [...new Set(assignments)].map((assignment) => {
		const members = eligible.filter((_, i) => assignments[i] === assignment);
		const endHappiness = members.map((t) => t.points.at(-1)!.happinessChange);
		const endGdp = members.map((t) => t.points.at(-1)!.gdpChange);
		return {
			members,
			windows: years.map((year, i) => {
				const happiness = members.map(t => t.points[i]!.happinessChange);
				return {
					year, growth: quantile(members.map(t => t.points[i]!.gdpChange), .5),
					change: quantile(happiness, .5), lower: quantile(happiness, .25), upper: quantile(happiness, .75)
				};
			}),
			centroid: years.map((year, i) => ({
				year,
				gdp: mean(members.map((t) => t.points[i]!.gdp)),
				happiness: mean(members.map((t) => t.points[i]!.happiness)),
				gdpChange: Math.expm1(mean(members.map((t) => Math.log1p(t.points[i]!.gdpChange / 100)))) * 100,
				happinessChange: mean(members.map((t) => t.points[i]!.happinessChange))
			})),
			medianGdp: quantile(endGdp, 0.5),
			medianHappiness: quantile(endHappiness, 0.5),
			happinessIqr: [quantile(endHappiness, 0.25), quantile(endHappiness, 0.75)] as [number, number],
			gdpIqr: [quantile(endGdp, 0.25), quantile(endGdp, 0.75)] as [number, number]
		};
	}).sort((a, b) => a.medianHappiness - b.medianHappiness || a.medianGdp - b.medianGdp);
	const clusters: TrajectoryCluster[] = groups.map((g, index) => ({
		...g,
		id: `pattern-${index + 1}`,
		label: g.medianHappiness < -0.5 ? 'Happiness under pressure'
			: g.medianHappiness < -0.15 ? (g.medianGdp > 35 ? 'Faster growth, happiness slips' : 'Slower growth, happiness slips')
			: g.medianHappiness < 0.3 ? 'Growth, mixed happiness'
			: g.medianGdp > 55 ? 'Stronger gains together' : 'Growth with happiness gains',
		color: CLUSTER_COLORS[index]
	}));
	const labelCounts = new Map(clusters.map((c) => [c.label, clusters.filter((g) => g.label === c.label).length]));
	clusters.forEach((c, index) => { if ((labelCounts.get(c.label) ?? 0) > 1) c.label += ` · ${index + 1}`; });
	const membership = new Map(clusters.flatMap((g) => g.members.map((t) => [t.country.whrName, g.id] as const)));
	const model = { years, trajectories, clusters, membership, excludedCount: trajectories.length - eligible.length, groupedCount: eligible.length };
	cache.set(data, model);
	return model;
}

/** Preserve the exact x value. Only y offsets encode packing, never a second variable. */
export function packOutcomes(xs: number[], height: number) {
	const order = xs.map((x,i) => ({x,i})).sort((a,b) => a.x - b.x);
	for (let radius = 6; radius > 0; radius -= .25) {
		const spacing = radius * 2 + 2;
		const placed: { x: number; y: number; i: number }[] = [];
		for (const item of order) {
			const close = placed.filter(p => item.x - p.x < spacing);
			const candidates = [0];
			for (const other of close) {
				const dy = Math.sqrt(spacing ** 2 - (item.x - other.x) ** 2) + .01;
				candidates.push(other.y + dy, other.y - dy);
			}
			const y = candidates.sort((a,b)=>Math.abs(a)-Math.abs(b)).find(offset =>
				Math.abs(offset) + radius + 1 <= height / 2 &&
				close.every(p => Math.hypot(item.x-p.x, offset-p.y) >= spacing)
			);
			if (y === undefined) break;
			placed.push({...item, y});
		}
		if (placed.length === xs.length) return {radius, offsets: placed.sort((a,b)=>a.i-b.i).map(p=>p.y)};
	}
	// Even a group in which all countries have identical values must remain reachable.
	const step = height / Math.max(1,xs.length);
	return {radius: step * .4, offsets: xs.map((_,i) => step*(i+.5)-height/2)};
}

/** Hit-test country paths in the same coordinate system as the plotted small multiples. */
export function nearestTrajectory(
	members: Trajectory[], x: (change: number) => number, y: (change: number) => number,
	pointer: [number, number], tolerance = 7
): Trajectory | null {
	let best: Trajectory | null = null;
	let bestDistance = tolerance * tolerance;
	for (const trajectory of members) {
		let previous: TrajectoryPoint | null = null;
		for (const p of trajectory.points) {
			if (!p) { previous = null; continue; }
			// Hit-test only real segments. A gap in the survey calendar breaks the line.
			const a = previous && previous.year + 1 === p.year ? previous : p;
			const ax = x(a.gdpChange), ay = y(a.happinessChange);
			const dx = x(p.gdpChange) - ax, dy = y(p.happinessChange) - ay;
			const mx = pointer[0] - ax, my = pointer[1] - ay;
			const t = Math.max(0, Math.min(1, (mx * dx + my * dy) / (dx * dx + dy * dy || 1)));
			const distance = (mx - t * dx) ** 2 + (my - t * dy) ** 2;
			if (distance < bestDistance) {
				bestDistance = distance;
				best = trajectory;
			}
			previous = p;
		}
	}
	return best;
}
