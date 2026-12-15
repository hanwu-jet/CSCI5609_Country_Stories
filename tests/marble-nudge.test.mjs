import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import * as d3 from 'd3';

import { marbleNudges, brushSpring, pushMarble, BRUSH_DECAY, MAX_NUDGE_SPEED } from '../src/lib/journey/marbleNudge.ts';
import { createJarLayout, constrainMarble, jarBounds } from '../src/lib/journey/jarLayout.ts';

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

test('a sweep reaches intermediate contacts even when both ends are empty', () => {
	const nodes = [0, 1, 2, 3, 4].map(i => marble('ball ' + i, 200 + 25 * i));
	nodes.push(marble('Far', 250, 260));
	const before = structuredClone(nodes);
	const cooldown = new Map();
	const a = { ...previous, x: 150 }, b = { ...current, x: 350 };
	const impulses = marbleNudges(nodes, a, b, cooldown);
	assert.deepEqual(impulses.map(i => i.id), nodes.slice(0, 5).map(n => n.id));
	assert.ok(impulses.every(i => i.vx > 0 && i.vy === 0));
	assert.deepEqual(nodes, before);
	assert.equal(cooldown.size, 0, 'the caller owns interaction history');
	assert.deepEqual(marbleNudges(nodes, { ...a, y: 100 }, { ...b, y: 100 }, cooldown), []);
});

test('center hits follow motion and glancing hits split to opposite sides of the path', () => {
	const nodes = [marble('top', 200, 208), marble('bottom', 200, 232)];
	const a = { ...previous, x: 160 }, b = { ...current, x: 240 };
	const [top, bottom] = marbleNudges(nodes, a, b, new Map());
	assert.ok(top.vx > 0 && bottom.vx > 0 && top.vy < 0 && bottom.vy > 0);
	const [back] = marbleNudges(nodes, { ...a, x: b.x }, { ...b, x: a.x }, new Map());
	assert.ok(back.vx < 0 && back.vy < 0);
	const [vertical] = marbleNudges([marble('center')], { ...a, x: 200, y: 260 }, { ...b, x: 200, y: 180 }, new Map());
	assert.ok(vertical.vx === 0 && vertical.vy < 0);
});

test('the same stroke at higher speed transfers more momentum, with a cap even on repeated hits', () => {
	const node = marble('A');
	const impulse = ms => marbleNudges([node], previous, { ...current, time: previous.time + ms }, new Map())[0];
	assert.ok(impulse(140).vx < impulse(50).vx && impulse(50).vx < impulse(10).vx);
	assert.equal(impulse(10).vx, MAX_NUDGE_SPEED);
	pushMarble(node, impulse(10));
	pushMarble(node, impulse(10));
	assert.equal(node.vx, MAX_NUDGE_SPEED);
	assert.deepEqual(marbleNudges([node], previous, { ...current, time: NaN }, new Map()), []);
});

test('a fast mouse crossing cannot launch a marble across the jar', () => {
	const impulses = marbleNudges([marble('A')], { x: -10000, y: 220, time: 1000 }, current, new Map());
	assert.equal(impulses.length, 1);
	assert.ok(impulses[0].vx > 0 && impulses[0].vx <= 10);
	assert.equal(impulses[0].vy, 0);
});

function makeSimulation(nodes) {
	return d3.forceSimulation(nodes).stop().velocityDecay(BRUSH_DECAY)
		.force('collide', d3.forceCollide(n => n.r + 1.05).strength(1).iterations(3))
		.force('brush', brushSpring(nodes));
}

test('a touching neighbor receives momentum and both disks settle back into place', () => {
	for (const paired of [false, true]) {
		const nodes = [marble('A'), ...(paired ? [marble('B', 222.1)] : [])];
		const before = structuredClone(nodes);
		const impulses = marbleNudges(nodes, previous, current, new Map());
		assert.equal(impulses.length, 1, 'only the first marble is hit directly');
		const simulation = makeSimulation(nodes);
		pushMarble(nodes[0], impulses[0]);
		simulation.tick(7);
		for (const [i, node] of nodes.entries()) {
			const travel = node.x - before[i].x;
			assert.ok(travel > 4 && travel < 13, 'a visible but local movement');
		}
		simulation.tick(50);
		for (const [i, node] of nodes.entries()) {
			assert.ok(Math.hypot(node.vx, node.vy) < 0.05);
			assert.ok(Math.hypot(node.x - before[i].x, node.y - before[i].y) < 0.15);
			assert.deepEqual([node.id, node.r, node.gdp, node.happiness], [before[i].id, before[i].r, before[i].gdp, before[i].happiness]);
		}
		if (paired) assert.ok(nodes[1].x - nodes[0].x >= nodes[0].r + nodes[1].r);
	}
});

test('a fast sweep through all 167 real marbles stays inside the glass and settles', async () => {
	const data = JSON.parse(await readFile(new URL('../static/data/explorer.json', import.meta.url), 'utf8'));
	const nodes = createJarLayout(data.countries, 2025);
	const simulation = makeSimulation(nodes).force('brush', null).velocityDecay(0.6);
	for (let i = 0; i < 220; i++) {
		simulation.tick();
		for (const node of nodes) constrainMarble(node);
	}
	const resting = structuredClone(nodes);
	simulation.velocityDecay(BRUSH_DECAY).force('brush', brushSpring(nodes));
	const history = new Map();
	const peaks = new Map();
	for (let frame = 0; frame < 80; frame++) {
		if (frame < 20) {
			const start = { x: 150 + 21 * frame, y: 252, time: frame * 16 };
			const end = { x: start.x + 21, y: start.y, time: start.time + 16 };
			for (const impulse of marbleNudges(nodes, start, end, history)) {
				pushMarble(nodes.find(n => n.id === impulse.id), impulse);
				history.set(impulse.id, end.time);
			}
		}
		simulation.tick();
		for (const [i, node] of nodes.entries()) {
			constrainMarble(node, 0.62);
			const [left, right] = jarBounds(node.y, node.r);
			assert.ok(node.x >= left && node.x <= right && node.y >= 126 + node.r && node.y <= 377 - node.r);
			const displacement = Math.hypot(node.x - resting[i].x, node.y - resting[i].y);
			peaks.set(node.id, Math.max(peaks.get(node.id) ?? 0, displacement));
			if (frame === 79) assert.ok(displacement < 0.35, node.id + ' should settle');
		}
	}
	assert.ok([...peaks.values()].filter(d => d > 7).length >= 10);
	assert.ok([...peaks].some(([id, d]) => !history.has(id) && d > 4), 'a collision should move a neighboring country');
	assert.ok(Math.max(...peaks.values()) < 35);
});
