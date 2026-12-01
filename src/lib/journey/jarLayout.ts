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

export function constrainMarble(node: JarMarble) {
	const low = 126 + node.r;
	const high = 377 - node.r;
	const oldY = node.y;
	node.y = Math.max(low, Math.min(high, node.y));
	if (node.y !== oldY) node.vy = 0;
	const [left, right] = jarBounds(node.y, node.r);
	const oldX = node.x;
	node.x = Math.max(left, Math.min(right, node.x));
	if (node.x !== oldX) node.vx = 0;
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

/** Seeded layout: location is arbitrary and never encodes a country's data. */
export function createJarLayout(countries: Country[], year: number, seed = 5609): JarMarble[] {
	const random = d3.randomLcg(seed / 2147483647);
	const nodes = [...countries].sort((a, b) => a.whrName.localeCompare(b.whrName, 'en')).map((country): JarMarble => {
		const point = country.series.find((p) => p.y === year);
		const gdp = point?.gdp != null && Number.isFinite(point.gdp) && point.gdp > 0 ? point.gdp : null;
		const happiness = point && Number.isFinite(point.ladder) ? point.ladder : null;
		const r = marbleRadius(gdp, countries.length);
		const y = 142 + random() * 215;
		const [left, right] = jarBounds(y, r);
		return { id: country.whrName, country, gdp, happiness, r, x: left + random() * (right - left), y, targetX: 0, targetY: 0 };
	});
	const simulation = d3.forceSimulation(nodes).randomSource(random)
		.force('collide', d3.forceCollide<JarMarble>((n) => n.r + 1.05).strength(1).iterations(3))
		.force('center-x', d3.forceX<JarMarble>(360).strength(0.003))
		.force('center-y', d3.forceY<JarMarble>(263).strength(0.003))
		.velocityDecay(0.55).stop();
	for (let i = 0; i < 260; i++) {
		simulation.tick();
		for (const node of nodes) constrainMarble(node);
	}
	simulation.stop();
	for (const node of nodes) {
		node.vx = 0;
		node.vy = 0;
		node.targetX = node.x;
		node.targetY = node.y;
	}
	return nodes;
}
