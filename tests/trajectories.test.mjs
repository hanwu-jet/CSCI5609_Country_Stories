import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// The model has no runtime imports. Transpile its types in memory so these pure
// data checks run with Node's test runner and the project's existing TypeScript.
const source = await readFile(new URL('../src/lib/explorer/trajectories.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
	compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext }
}).outputText;
const { buildTrajectoryModel, nearestTrajectory, packOutcomes } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);
const realData = JSON.parse(await readFile(new URL('../static/data/explorer.json', import.meta.url), 'utf8'));
const clone = (value) => structuredClone(value);
const valid = (p) => p && Number.isFinite(p.gdp) && p.gdp > 0 && Number.isFinite(p.ladder);
const close = (actual, expected, message) => assert.ok(Math.abs(actual - expected) < 1e-9, `${message}: ${actual} != ${expected}`);
const average = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
const quantile = (values, q) => {
	const sorted = values.toSorted((a, b) => a - b);
	const index = (sorted.length - 1) * q;
	const lower = Math.floor(index);
	return sorted[lower] * (1 - (index - lower)) + sorted[Math.ceil(index)] * (index - lower);
};
const memberships = (model) => [...model.membership].toSorted(([a], [b]) => a.localeCompare(b));
const point = (y, gdp, ladder) => ({ y, gdp, ladder, lo: null, hi: null, pop: 1000000, rank: 1 });
const country = (name, series) => ({ name, whrName: name, iso3: null, geo: null, region: 'Test', income: null, series });
const fixture = (countries, years = [2020, 2021, 2022]) => ({ ...realData, countries, years });
const completeSeries = () => [point(2020, 1000, 5), point(2021, 1100, 5.1), point(2022, 1200, 5.2)];

test('real data: each complete country is grouped exactly once and incomplete countries are counted', () => {
	const data = clone(realData);
	const before = JSON.stringify(data);
	const model = buildTrajectoryModel(data);
	const eligible = data.countries.filter((c) => data.years.every((y) => valid(c.series.find((p) => p.y === y))));
	assert.equal(model.trajectories.length, 167);
	assert.equal(model.groupedCount, 127);
	assert.equal(model.excludedCount, 40);
	assert.equal(model.groupedCount, eligible.length);
	assert.equal(model.groupedCount + model.excludedCount, data.countries.length);
	assert.equal(model.clusters.length, 4);
	assert.equal(new Set(model.clusters.map((g) => g.label)).size, model.clusters.length, 'real-data pattern controls need distinguishable labels');
	const allMembers = model.clusters.flatMap((g) => g.members.map((t) => t.country.whrName));
	assert.equal(new Set(allMembers).size, allMembers.length);
	assert.deepEqual(allMembers.toSorted(), eligible.map((c) => c.whrName).toSorted());
	assert.deepEqual([...model.membership.keys()].toSorted(), allMembers.toSorted());
	for (const trajectory of model.trajectories) {
		assert.equal(model.membership.has(trajectory.country.whrName), trajectory.complete);
	}
	assert.equal(JSON.stringify(data), before, 'building the model must not mutate source observations');
});

test('real data: clustering is deterministic across fresh objects and source row order', () => {
	const original = buildTrajectoryModel(clone(realData));
	const reordered = clone(realData);
	reordered.countries.reverse();
	reordered.years.reverse();
	for (const c of reordered.countries) c.series.reverse();
	const rebuilt = buildTrajectoryModel(reordered);
	assert.deepEqual(rebuilt.years, original.years);
	assert.deepEqual(memberships(rebuilt), memberships(original));
	assert.deepEqual(rebuilt.clusters.map((g) => g.centroid), original.clusters.map((g) => g.centroid));
});

test('real data: baseline changes use the first common window and preserve observed absolute values', () => {
	const model = buildTrajectoryModel(clone(realData));
	for (const t of model.trajectories) {
		const baseline = t.country.series.find((p) => p.y === model.years[0]);
		assert.equal(t.hasBaseline, Boolean(valid(baseline)));
		for (let i = 0; i < model.years.length; i++) {
			const sourcePoint = t.country.series.find((p) => p.y === model.years[i]);
			const p = t.points[i];
			if (!valid(sourcePoint)) { assert.equal(p, null); continue; }
			assert.equal(p.gdp, sourcePoint.gdp);
			assert.equal(p.happiness, sourcePoint.ladder);
			if (t.hasBaseline) {
				close(p.gdpChange, (sourcePoint.gdp - baseline.gdp) / baseline.gdp * 100, 'GDP percent change');
				close(p.happinessChange, sourcePoint.ladder - baseline.ladder, 'life-evaluation point change');
			} else {
				assert.ok(Number.isNaN(p.gdpChange));
				assert.ok(Number.isNaN(p.happinessChange));
			}
		}
	}
});

test('real data: cluster medians, endpoint IQRs and mean paths match member observations', () => {
	const model = buildTrajectoryModel(clone(realData));
	for (const g of model.clusters) {
		const endGdp = g.members.map((t) => t.points.at(-1).gdpChange);
		const endHappiness = g.members.map((t) => t.points.at(-1).happinessChange);
		close(g.medianGdp, quantile(endGdp, 0.5), 'endpoint GDP median');
		close(g.medianHappiness, quantile(endHappiness, 0.5), 'endpoint happiness median');
		for (const [index, q] of [0.25, 0.75].entries()) {
			close(g.gdpIqr[index], quantile(endGdp, q), 'GDP quartile');
			close(g.happinessIqr[index], quantile(endHappiness, q), 'happiness quartile');
		}
		for (const [i, p] of g.centroid.entries()) {
			assert.equal(p.year, model.years[i]);
			const points = g.members.map((t) => t.points[i]);
			const logRatios = g.members.map((t) => Math.log(t.points[i].gdp / t.points[0].gdp));
			close(p.gdp, average(points.map((p) => p.gdp)), 'mean absolute GDP');
			close(p.happiness, average(points.map((p) => p.happiness)), 'mean absolute happiness');
			close(p.gdpChange, (Math.exp(average(logRatios)) - 1) * 100, 'geometric mean GDP ratio');
			close(p.happinessChange, average(points.map((p) => p.happinessChange)), 'mean happiness change');
			assert.ok(Object.values(p).every(Number.isFinite), 'cluster summaries must remain finite');
		}
	}
});

const shapeData = () => fixture([
	...[-1, 1].flatMap((incomeDirection) => [-1, 1].flatMap((happinessDirection) =>
		[1, 2].map((replicate) => country(`Shape ${incomeDirection} ${happinessDirection} ${replicate}`, [
			point(2020, 1000, 5),
			point(2021, incomeDirection === 1 ? 1500 : 750, 5 + happinessDirection),
			point(2022, 1200, 5.5)
		]))
	))
]);

test('synthetic data: distinct middle paths form distinct clusters even with identical endpoints', () => {
	const model = buildTrajectoryModel(shapeData());
	assert.equal(model.clusters.length, 4);
	assert.equal(model.groupedCount, 8);
	const ids = [];
	for (const incomeDirection of [-1, 1]) {
		for (const happinessDirection of [-1, 1]) {
			const first = model.membership.get(`Shape ${incomeDirection} ${happinessDirection} 1`);
			const second = model.membership.get(`Shape ${incomeDirection} ${happinessDirection} 2`);
			assert.equal(first, second, 'identical paths should stay together');
			ids.push(first);
		}
	}
	assert.equal(new Set(ids).size, 4, 'both income and happiness path shapes must influence clustering');
});

test('synthetic data: changing absolute income levels or happiness baselines does not change relative-pattern groups', () => {
	const original = shapeData();
	const shifted = clone(original);
	for (const [i, c] of shifted.countries.entries()) {
		for (const p of c.series) { p.gdp *= (i + 1) * 100; p.ladder += i / 10; }
	}
	const groups = (model) => model.clusters.map((g) => g.members.map((t) => t.country.whrName).toSorted()).sort((a, b) => a[0].localeCompare(b[0]));
	assert.deepEqual(groups(buildTrajectoryModel(shifted)), groups(buildTrajectoryModel(original)));
});

test('synthetic data: missing, zero, negative and nonfinite observations are excluded without imputation', () => {
	const missingBaseline = country('No baseline', completeSeries().slice(1));
	const missingMiddle = country('No middle', completeSeries().filter((p) => p.y !== 2021));
	const invalid = [null, 0, -100, NaN, Infinity].map((gdp, i) => {
		const series = completeSeries(); series[1].gdp = gdp;
		return country(`Invalid GDP ${i}`, series);
	});
	const invalidHappiness = country('Invalid happiness', completeSeries());
	invalidHappiness.series[1].ladder = NaN;
	const model = buildTrajectoryModel(fixture([country('Complete', completeSeries()), missingBaseline, missingMiddle, ...invalid, invalidHappiness]));
	assert.equal(model.groupedCount, 1);
	assert.equal(model.excludedCount, 8);
	assert.deepEqual([...model.membership.keys()], ['Complete']);
	for (const t of model.trajectories.filter((t) => t.country.whrName !== 'Complete')) {
		assert.ok(t.points.some((p) => p === null));
		assert.equal(t.complete, false);
	}
	const baseline = model.trajectories.find((t) => t.country.whrName === 'No baseline');
	assert.equal(baseline.hasBaseline, false);
	assert.equal(baseline.points[0], null);
	assert.equal(baseline.points[1].gdp, 1100, 'observed level values remain available');
	assert.ok(Number.isNaN(baseline.points[1].gdpChange), 'a later window must not silently become the baseline');
});

test('synthetic data: excluded partial trajectories cannot alter cluster membership', () => {
	const original = shapeData();
	const withPartial = clone(original);
	withPartial.countries.push(country('Partial outlier', [point(2021, 1e12, -1000), point(2022, 1, 1000)]));
	assert.deepEqual(memberships(buildTrajectoryModel(withPartial)), memberships(buildTrajectoryModel(original)));
});

test('edge cases: empty data, fewer than two windows and identical paths remain safe', () => {
	for (const data of [fixture([]), fixture([country('One point', [point(2020, 1000, 5)])], [2020])]) {
		const model = buildTrajectoryModel(data);
		assert.equal(model.groupedCount, 0);
		assert.equal(model.clusters.length, 0);
		assert.equal(model.membership.size, 0);
		assert.equal(model.excludedCount, data.countries.length);
	}
	const identical = fixture(Array.from({ length: 6 }, (_, i) => country(`Same ${i}`, completeSeries())));
	const model = buildTrajectoryModel(identical);
	assert.equal(model.groupedCount, 6);
	assert.equal(model.clusters.length, 1, 'do not manufacture four distinct patterns from identical paths');
	assert.equal(model.clusters[0].members.length, 6);
	assert.ok(model.clusters[0].centroid.every((p) => Object.values(p).every(Number.isFinite)));
});

test('linked small multiples and the middle-half band agree with all the countries at each date', () => {
	const model = buildTrajectoryModel(realData);
	for (const group of model.clusters) {
		assert.deepEqual(group.windows.map(w => w.year), model.years);
		for (const [i,w] of group.windows.entries()) {
			const rows = group.members.map(t => t.points[i]);
			const changes = rows.map(p => p.happinessChange);
			close(w.growth, quantile(rows.map(p => p.gdpChange), .5), 'GDP median');
			close(w.lower, quantile(changes, .25), 'lower quartile');
			close(w.change, quantile(changes, .5), 'score median');
			close(w.upper, quantile(changes, .75), 'upper quartile');
		}
	}
});

test('distribution dots preserve the x axis and stay disjoint at several widths, including ties', () => {
	function check(xs) {
		const before = [...xs];
		const { radius, offsets } = packOutcomes(xs, 82);
		assert.deepEqual(xs, before);
		assert.equal(offsets.length, xs.length);
		assert.ok(radius > 0);
		for (let i = 0; i < xs.length; ++i) {
			assert.ok(Math.abs(offsets[i]) + radius <= 41);
			for (let j = 0; j < i; ++j) {
				assert.ok(Math.hypot(xs[i]-xs[j], offsets[i]-offsets[j]) >= 2*radius);
			}
		}
	}
	for (const g of buildTrajectoryModel(realData).clusters) {
		for (const width of [240,365,495]) {
			check(g.members.map(t => 20+(t.points.at(-1).happinessChange+3)*(width-40)/6));
		}
	}
	check(Array(42).fill(50));
	check([]);
});

test('hover picks the closest visible country segment and respects breaks and end points', () => {
	const project = v => v;
	const path = (height, last = 2012) => ({ points: [
		{ year: 2011, gdpChange: 0, happinessChange: height },
		{ year: last, gdpChange: 100, happinessChange: height }
	] });
	const a = path(0);
	const b = path(4);
	const hover = (members, x, y) => nearestTrajectory(members, project, project, [x, y]);
	assert.equal(hover([a, b], 35, 0.5), a);
	assert.equal(hover([a, b], 35, 3.5), b);
	assert.equal(hover([a, b], 102, 0.5), a);
	assert.equal(hover([a, b], 35, 23), null);
	assert.equal(hover([a, b], 115, 3), null);
	assert.equal(hover([path(0, 2014)], 35, 0.1), null);
});
