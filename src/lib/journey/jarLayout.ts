import * as d3 from 'd3';
import type { Country } from '../explorer/types';

export const JAR_WIDTH = 720;
export const JAR_HEIGHT = 440;
export const GDP_DOMAIN: [number, number] = [700, 170000];
export const HAPPINESS_DOMAIN: [number, number] = [1, 8.5];

export type JarMarble = d3.SimulationNodeDatum & {
	id: string;
	country: Country;
	gdp: number | null;
	happiness: number | null;
	r: number;
	x: number;
	y: number;
	targetX: number;
	targetY: number;
};

/** A conservative interior, inset from the glass and its curved shoulders. */
export function jarBounds(y: number, r: number): [number, number] {
	const side = 94 + Math.max(0, 185 - y) + Math.max(0, y - 336) * 0.5;
	return [side + r, JAR_WIDTH - side - r];
}

export function constrainMarble(node: JarMarble, restitution = 0) {
	const low = 126 + node.r;
	const high = 377 - node.r;
	const oldY = node.y;
	node.y = Math.max(low, Math.min(high, node.y));
	if (node.y !== oldY) node.vy = -(node.vy ?? 0) * restitution;
	const [left, right] = jarBounds(node.y, node.r);
	const oldX = node.x;
	node.x = Math.max(left, Math.min(right, node.x));
	if (node.x !== oldX) node.vx = -(node.vx ?? 0) * restitution;
	if (node.fx != null) node.fx = node.x;
	if (node.fy != null) node.fy = node.y;
}

/** Radius², and therefore area, is linear in log GDP. Missing GDP gets a marker size. */
export function marbleRadius(gdp: number | null, count = 167): number {
	const density = Math.min(1, Math.sqrt(167 / Math.max(1, count)));
	if (gdp === null) return 8 * density;
	const t = Math.max(0, Math.min(1, Math.log(gdp / GDP_DOMAIN[0]) / Math.log(GDP_DOMAIN[1] / GDP_DOMAIN[0])));
	return Math.sqrt(7.2 ** 2 + t * (15.2 ** 2 - 7.2 ** 2)) * density;
}

function compareGdp(a: JarMarble, b: JarMarble): number {
	if (a.gdp === null && b.gdp === null) return a.id.localeCompare(b.id, 'en');
	if (a.gdp === null) return -1;
	if (b.gdp === null) return 1;
	return a.gdp - b.gdp || a.id.localeCompare(b.id, 'en');
}

/** Seeded layout with larger GDP marbles settling lower in the jar. */
export function createJarLayout(countries: Country[], year: number, seed = 5609): JarMarble[] {
	const random = d3.randomLcg(seed / 2147483647);
	const nodes = [...countries].sort((a, b) => a.whrName.localeCompare(b.whrName, 'en')).map((country): JarMarble => {
		const point = country.series.find((p) => p.y === year);
		const gdp = point?.gdp != null && Number.isFinite(point.gdp) && point.gdp > 0 ? point.gdp : null;
		const happiness = point && Number.isFinite(point.ladder) ? point.ladder : null;
		const r = marbleRadius(gdp, countries.length);
		return { id: country.whrName, country, gdp, happiness, r, x: 0, y: 0, targetX: 0, targetY: 0 };
	});
	const byGdp = [...nodes].sort(compareGdp);
	const rows: JarMarble[][] = [];
	let row: JarMarble[] = [];
	let rowWidth = 0;
	for (const node of [...byGdp].reverse()) {
		const width = node.r * 2 + 1.05;
		if (row.length && rowWidth + width > 500) {
			rows.push(row);
			row = [];
			rowWidth = 0;
		}
		row.push(node);
		rowWidth += width;
	}
	if (row.length) rows.push(row);

	let rowBottom = 377;
	for (const current of rows) {
		const maxRadius = Math.max(...current.map((node) => node.r));
		const positions = current.map((node) => ({ node, y: rowBottom - node.r }));
		const bounds = positions.map(({ node, y }) => jarBounds(y, node.r));
		const left = Math.max(...bounds.map(([min]) => min));
		const right = Math.min(...bounds.map(([, max]) => max));
		const width = current.reduce((sum, node) => sum + node.r * 2 + 1.05, 0) - 1.05;
		const slack = Math.max(0, right - left - width);
		let cursor = left + random() * slack;
		for (const { node, y } of positions) {
			node.targetX = cursor + node.r;
			node.targetY = y;
			node.x = node.targetX;
			node.y = node.targetY;
			cursor += node.r * 2 + 1.05;
		}
		rowBottom -= maxRadius * 2 + 1.05;
	}
	for (const node of nodes) {
		node.vx = 0;
		node.vy = 0;
	}
	return nodes;
}
