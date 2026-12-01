import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// Resolve D3 before importing the in-memory module: a data: URL has no package
// directory from which to resolve bare runtime imports.
const source = await readFile(new URL('../src/lib/journey/jarLayout.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
	compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext }
}).outputText.replace(/from ['"]d3['"]/g, `from ${JSON.stringify(import.meta.resolve('d3'))}`);
const { createJarLayout, jarBounds, marbleRadius, GDP_DOMAIN } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);
const data = JSON.parse(await readFile(new URL('../static/data/explorer.json', import.meta.url), 'utf8'));
const sourceSnapshot = JSON.stringify(data);
const layouts = new Map(data.years.map((year) => [year, createJarLayout(data.countries, year)]));
const names = data.countries.map((c) => c.whrName).toSorted();

test('jar retains every country in all 14 survey windows and uses only that window’s observations', () => {
	assert.equal(data.years.length, 14);
	assert.equal(names.length, 167);
	for (const [year, nodes] of layouts) {
		assert.equal(nodes.length, 167, `country count in ${year}`);
		assert.deepEqual(nodes.map((n) => n.id).toSorted(), names, `unique country coverage in ${year}`);
		for (const n of nodes) {
			const observation = n.country.series.find((p) => p.y === year);
			const gdp = observation?.gdp != null && Number.isFinite(observation.gdp) && observation.gdp > 0 ? observation.gdp : null;
			const happiness = observation && Number.isFinite(observation.ladder) ? observation.ladder : null;
			assert.equal(n.gdp, gdp, `${n.id} GDP in ${year}`);
			assert.equal(n.happiness, happiness, `${n.id} happiness in ${year}`);
		}
	}
	assert.equal(JSON.stringify(data), sourceSnapshot, 'layout must not mutate source observations');
});

test('missing observations retain a nonzero marble without inventing GDP or happiness', () => {
	const latest = layouts.get(2025);
	assert.equal(latest.filter((n) => n.gdp === null).length, 23);
	assert.equal(latest.filter((n) => n.happiness === null).length, 20);
	assert.ok(latest.some((n) => n.gdp === null && n.happiness !== null), 'one measure can remain available when the other is missing');
	for (const nodes of layouts.values()) {
		for (const n of nodes.filter((n) => n.gdp === null)) {
			assert.ok(n.r > 0, `${n.id} must remain visible`);
			assert.equal(n.r, marbleRadius(null, nodes.length));
			assert.notEqual(n.gdp, 0, 'missing GDP is not represented as a zero observation');
		}
	}
});

test('seeded positions are deterministic; stirring changes placement but preserves size and color values', () => {
	const first = layouts.get(2025);
	const repeated = createJarLayout([...data.countries].reverse(), 2025);
	assert.deepEqual(repeated.map((n) => [n.id, n.x, n.y]), first.map((n) => [n.id, n.x, n.y]), 'source ordering must not change the seeded layout');
	const stirred = createJarLayout(data.countries, 2025, 6622);
	assert.ok(stirred.some((n, i) => Math.hypot(n.x - first[i].x, n.y - first[i].y) > 10), 'a new seed should rearrange the jar');
	assert.deepEqual(stirred.map((n) => [n.id, n.r, n.gdp, n.happiness]), first.map((n) => [n.id, n.r, n.gdp, n.happiness]));
});

test('initial layouts keep all marble disks inside the jar without overlapping', () => {
	for (const [year, nodes] of layouts) {
		for (let i = 0; i < nodes.length; i++) {
			const n = nodes[i];
			assert.ok([n.x, n.y, n.r].every(Number.isFinite), `${n.id} needs finite geometry in ${year}`);
			assert.ok(n.y - n.r >= 126 - 1e-8 && n.y + n.r <= 377 + 1e-8, `${n.id} vertical bounds in ${year}`);
			const [left, right] = jarBounds(n.y, n.r);
			assert.ok(n.x >= left - 1e-8 && n.x <= right + 1e-8, `${n.id} curved side bounds in ${year}`);
			for (let j = 0; j < i; j++) {
				const other = nodes[j];
				const distance = Math.hypot(n.x - other.x, n.y - other.y);
				assert.ok(distance + 0.1 >= n.r + other.r, `${n.id} overlaps ${other.id} in ${year}`);
			}
		}
	}
});

test('equal multiplicative GDP changes produce equal area changes, with fixed domain limits', () => {
	const area = (gdp) => Math.PI * marbleRadius(gdp) ** 2;
	const a = area(1000), b = area(10000), c = area(100000);
	assert.ok(a < b && b < c);
	assert.ok(Math.abs((b - a) - (c - b)) < 1e-8, 'equal log intervals must map to equal area increments');
	assert.ok(Math.abs(b / a - 10) > 1, 'area must not be mistaken for raw GDP proportionality');
	assert.equal(marbleRadius(GDP_DOMAIN[0] / 10), marbleRadius(GDP_DOMAIN[0]));
	assert.equal(marbleRadius(GDP_DOMAIN[1] * 10), marbleRadius(GDP_DOMAIN[1]));
});
