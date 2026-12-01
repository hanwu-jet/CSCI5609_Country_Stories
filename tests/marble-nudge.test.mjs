import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';
import * as d3 from 'd3';

const source = await readFile(new URL('../src/lib/journey/marbleNudge.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
	compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext }
}).outputText;
const { marbleNudges } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);
const previous = { x: 185, y: 220, time: 1000 };
const current = { x: 200, y: 220, time: 1050 };
const marble = (id, x = 200, y = 220) => ({ id, x, y, r: 10, gdp: 12500, happiness: 6.75 });

test('resting pointers, re-entry after a pause and pinned click targets exert no new hover force', () => {
	const node = marble('A');
	assert.deepEqual(marbleNudges([node], current, { ...current, time: 1100 }, new Map()), []);
	assert.deepEqual(marbleNudges([node], previous, { ...current, time: 2000 }, new Map()), []);
	assert.deepEqual(marbleNudges([{ ...node, fx: node.x, fy: node.y }], previous, current, new Map()), []);
	assert.deepEqual(marbleNudges([node], previous, current, new Map([['A', 900]])), [], 'a recently brushed marble needs time to settle');
	assert.equal(marbleNudges([node], previous, current, new Map([['A', 750]])).length, 1);
});

test('a brush is local and leaves all country measurements and source objects untouched', () => {
	const nodes = [marble('A'), marble('B', 204), marble('C', 196), marble('D', 210), marble('Far', 260)];
	const before = structuredClone(nodes);
	const cooldown = new Map();
	const impulses = marbleNudges(nodes, previous, current, cooldown);
	assert.equal(impulses.length, 3, 'only the three nearest contacts receive direct momentum');
	assert.ok(impulses.every((p) => p.id !== 'Far' && p.id !== 'D'));
	assert.deepEqual(nodes, before);
	assert.equal(cooldown.size, 0, 'the caller owns interaction history');
	assert.deepEqual(marbleNudges(nodes, previous, { x: 400, y: 100, time: 1050 }, cooldown), [], 'passing over empty glass must not move the whole jar');
});

test('a fast mouse crossing cannot launch a marble across the jar', () => {
	const impulses = marbleNudges([marble('A')], { x: -10000, y: 220, time: 1000 }, current, new Map());
	assert.equal(impulses.length, 1);
	assert.ok(impulses[0].vx > 0 && impulses[0].vx <= 10);
	assert.equal(impulses[0].vy, 0);
});

test('the existing D3 damping gives a short visible nudge and passes some motion to a touching neighbour', () => {
	for (const paired of [false, true]) {
		const nodes = [marble('A'), ...(paired ? [marble('B', 222.1)] : [])];
		const before = structuredClone(nodes);
		const impulses = marbleNudges(nodes, previous, current, new Map());
		assert.equal(impulses.length, 1, 'the neighbour must move through collision, not direct mouse force');
		Object.assign(nodes[0], { vx: impulses[0].vx, vy: impulses[0].vy });
		const simulation = d3.forceSimulation(nodes).stop().velocityDecay(0.6)
			.force('collide', d3.forceCollide((n) => n.r + 1.05).strength(1).iterations(3));
		for (let tick = 0; tick < 21; tick++) simulation.tick();
		simulation.stop();
		for (const [index, node] of nodes.entries()) {
			const displacement = Math.hypot(node.x - before[index].x, node.y - before[index].y);
			assert.ok(displacement >= 3 && displacement <= 7, `${node.id} moved ${displacement} SVG pixels`);
			assert.ok(Math.hypot(node.vx, node.vy) < 0.001, 'motion settles without a perpetual repulsion force');
			assert.deepEqual([node.id, node.r, node.gdp, node.happiness], [before[index].id, before[index].r, before[index].gdp, before[index].happiness]);
		}
		if (paired) assert.ok(nodes[1].x - nodes[0].x >= nodes[0].r + nodes[1].r, 'collision keeps the balls distinct');
	}
});
