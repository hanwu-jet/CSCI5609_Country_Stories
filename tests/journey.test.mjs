import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';
import { compile } from 'svelte/compiler';
import { render } from 'svelte/server';

const source = (path) => readFile(new URL(path, import.meta.url), 'utf8');
const moduleUrl = (code) => `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;
const transpile = (code) => ts.transpileModule(code, {
	compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext }
}).outputText;
const story = await import(moduleUrl(transpile(await source('../src/lib/journey/storyData.ts'))));
const { atYear, trajectorySummary, incomeNeighbour, dollars, score, SNAPSHOT_YEAR } = story;
const modelUrl = moduleUrl(transpile(await source('../src/lib/explorer/trajectories.ts')));
const { buildTrajectoryModel } = await import(modelUrl);
const data = JSON.parse(await source('../static/data/explorer.json'));
const point = (y, gdp, ladder) => ({ y, gdp, ladder, lo: null, hi: null, pop: null, rank: 1 });
const country = (name, series) => ({ name, whrName: name, iso3: null, geo: null, region: 'Test', income: null, series });
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`);
const freeze = (value) => {
	if (value && typeof value === 'object') { Object.freeze(value); for (const child of Object.values(value)) freeze(child); }
	return value;
};

test('snapshot lookup uses exactly the requested window and never carries another observation forward', () => {
	const c = country('Gaps', [point(2025, null, 6), point(2021, 1000, 5)]);
	assert.equal(SNAPSHOT_YEAR, 2025);
	assert.strictEqual(atYear(c), c.series[0]);
	assert.equal(atYear(c).gdp, null, 'do not borrow income from an earlier window');
	assert.strictEqual(atYear(c, 2021), c.series[1]);
	for (const year of [2020, 2022, 2024, 2026]) assert.equal(atYear(c, year), undefined);
	assert.equal(atYear(null), undefined);
	assert.equal(atYear(undefined), undefined);
});

test('real snapshot coverage distinguishes absent windows from happiness-only records', () => {
	const rows = data.countries.map((c) => ({ country: c, point: atYear(c) }));
	assert.equal(rows.length, 167);
	assert.equal(rows.filter(({ point }) => !point).length, 20);
	assert.equal(rows.filter(({ point }) => point && Number.isFinite(point.ladder)).length, 147);
	assert.equal(rows.filter(({ point }) => point && Number.isFinite(point.gdp) && point.gdp > 0 && Number.isFinite(point.ladder)).length, 144);
	assert.deepEqual(rows.filter(({ point }) => point && point.gdp === null).map(({ country }) => country.whrName).sort(), ['Taiwan Province of China', 'Venezuela', 'Yemen']);
	assert.equal(atYear(data.countries.find((c) => c.whrName === 'Angola')), undefined);
	assert.equal(atYear(data.countries.find((c) => c.whrName === 'Taiwan Province of China')).gdp, null);
});

test('formatters keep unavailable values distinct from an observed zero', () => {
	for (const absent of [null, undefined, NaN, Infinity, -Infinity]) {
		assert.equal(dollars(absent), 'Not available');
		assert.equal(score(absent), 'Not available');
	}
	assert.equal(dollars(0), '$0');
	assert.equal(score(0), '0.00');
	assert.equal(dollars(27369), '$27,369');
	assert.equal(score(7.439), '7.44');
});

test('trajectory summary uses actual first and last paired windows, not fixed years or precomputed period averages', () => {
	const c = freeze({ ...country('Partial', [
		point(2024, 2100, 4.8), point(2011, null, 4), point(2020, 1800, NaN),
		point(2012, 1500, 5), point(2025, null, 6), point(2010, 0, 4)
	]), change: { gdpPct: 999, ladder: 999 } });
	const before = c.series.map((p) => p.y);
	const summary = trajectorySummary(c);
	assert.equal(summary.first.y, 2012);
	assert.equal(summary.last.y, 2024);
	close(summary.gdpChange, 40);
	close(summary.happinessChange, -0.2);
	assert.deepEqual(c.series.map((p) => p.y), before, 'summary must not reorder shared source records');
	const india = trajectorySummary(data.countries.find((entry) => entry.whrName === 'India'));
	assert.equal(india.first.y, 2011);
	assert.equal(india.last.y, 2025);
	close(india.gdpChange, (9430 / 4865 - 1) * 100);
	close(india.happinessChange, 4.536 - 4.975);
});

test('trajectory summary requires two finite paired observations', () => {
	for (const gdp of [null, 0, -10, NaN, Infinity, -Infinity]) {
		const c = country('Invalid income', [point(2011, gdp, 5), point(2025, 2000, 6)]);
		assert.equal(trajectorySummary(c), null, `invalid first GDP ${gdp} must not generate a change`);
	}
	for (const ladder of [null, NaN, Infinity, -Infinity]) {
		assert.equal(trajectorySummary(country('Invalid score', [point(2011, 1000, ladder), point(2025, 2000, 6)])), null);
	}
	assert.equal(trajectorySummary(country('Empty', [])), null);
	assert.equal(trajectorySummary(country('Single', [point(2025, 1000, 5)])), null);
});

test('income neighbour uses proportional income closeness, independently of happiness', () => {
	const origin = country('Origin', [point(2025, 100, 5)]);
	const lower = country('Lower', [point(2025, 60, 10)]);
	const higher = country('Higher', [point(2025, 160, 0)]);
	const olderOnly = country('Old near match', [point(2024, 100, 5)]);
	assert.strictEqual(incomeNeighbour(origin, [origin, lower, higher, olderOnly]), higher,
		'160/100 is closer proportionally than 100/60, despite the larger dollar difference');
	lower.series[0].ladder = 0;
	higher.series[0].ladder = NaN;
	assert.strictEqual(incomeNeighbour(origin, [higher, lower, origin]), higher, 'happiness must not be used to pick the neighbour');
});

test('income neighbour respects the selected window and excludes the selected country by WHR identity', () => {
	const origin = country('Origin', [point(2021, 100, 5), point(2025, 300, 6)]);
	const a = country('A', [point(2021, 101, 6), point(2025, 500, 7)]);
	const b = country('B', [point(2021, 200, 6), point(2025, 301, 7)]);
	const alias = { ...origin, name: 'Different display label' };
	assert.strictEqual(incomeNeighbour(origin, [a, alias, b], 2021), a);
	assert.strictEqual(incomeNeighbour(origin, [a, alias, b]), b);
	assert.equal(incomeNeighbour(origin, [a, b], 2024), null);
	assert.equal(incomeNeighbour(origin, [origin, alias]), null);
	assert.equal(incomeNeighbour(origin, []), null);
});

test('income neighbours reject nonfinite or missing income at either end', () => {
	const good = country('Good', [point(2025, 100, 5)]);
	for (const gdp of [null, 0, -10, NaN, Infinity, -Infinity]) {
		const invalid = country('Invalid', [point(2025, gdp, 5)]);
		assert.equal(incomeNeighbour(invalid, [invalid, good]), null, `invalid origin GDP ${gdp}`);
		assert.equal(incomeNeighbour(good, [good, invalid]), null, `invalid candidate GDP ${gdp}`);
	}
});

test('income-neighbour ties are reproducible, proportional rescaling preserves the choice, and source arrays stay unchanged', () => {
	const origin = country('Origin', [point(2025, 100, 5)]);
	const a = country('Alpha', [point(2025, 50, 4)]);
	const z = country('Zulu', [point(2025, 200, 6)]);
	const all = freeze([origin, z, a]);
	assert.strictEqual(incomeNeighbour(origin, all), a);
	assert.strictEqual(incomeNeighbour(origin, [a, z, origin]), a);
	assert.deepEqual(all.map((c) => c.name), ['Origin', 'Zulu', 'Alpha']);
	const scaled = structuredClone(all);
	for (const c of scaled) for (const p of c.series) p.gdp *= 8;
	assert.equal(incomeNeighbour(scaled[0], scaled).whrName, 'Alpha');
});

// Render the actual PatternStory component without a browser. Resolve only its
// build-time module aliases in memory; no application source or emitted files change.
const replaceImport = (code, from, to) => code.replaceAll(`'${from}'`, JSON.stringify(to)).replaceAll(`"${from}"`, JSON.stringify(to));
let utilCode = transpile(await source('../src/lib/explorer/util.ts'));
utilCode = replaceImport(utilCode, 'd3', import.meta.resolve('d3'));
const { pairedSurveyWindow } = await import(moduleUrl(utilCode));
let componentCode = compile(await source('../src/lib/journey/PatternStory.svelte'), {
	filename: 'PatternStory.svelte', generate: 'server'
}).js.code;
for (const [from, to] of [
	['svelte/internal/server', import.meta.resolve('svelte/internal/server')],
	['d3', import.meta.resolve('d3')],
	['$app/paths', moduleUrl("export const resolve = (path) => '/review-base' + path;")],
	['../explorer/util', moduleUrl(utilCode)],
	['../explorer/trajectories', modelUrl]
]) componentCode = replaceImport(componentCode, from, to);
const { default: PatternStory } = await import(moduleUrl(componentCode));
const renderPattern = (countryName, input = data, showPaths = false) => {
	const focus = input.countries.find((c) => c.whrName === countryName);
	assert.ok(focus, `fixture has no WHR country named ${countryName}`);
	return render(PatternStory, { props: { data: input, country: focus, showPaths, oncompare: () => {} } }).body;
};

test('PatternStory renders real nearest-centroid peers and excludes the focused country from peer actions', () => {
	// These expected neighbours were independently checked in the original
	// normalized trajectory space, rather than by GDP alone or endpoint distance.
	const examples = [
		['China', 'Bosnia and Herzegovina', 'Philippines'],
		['India', 'Panama', 'Türkiye'],
		['Germany', 'Czechia', 'El Salvador'],
		['Belgium', 'Spain', 'Canada']
	];
	for (const [focus, first, second] of examples) {
		const html = renderPattern(focus);
		assert.ok(html.includes(`aria-label="Compare ${focus} with ${first}"`), `${focus}: first peer ${first}`);
		assert.ok(html.includes(`aria-label="Compare ${focus} with ${second}"`), `${focus}: second peer ${second}`);
		assert.ok(!html.includes(`aria-label="Compare ${focus} with ${focus}"`), 'a compare action must add a different country');
	}
});

test('PatternStory handoff keeps the selected country, chosen pattern, peers and app base path', () => {
	const focus = 'Bosnia and Herzegovina';
	const html = renderPattern(focus);
	const href = [...html.matchAll(/href="([^"]+)"/g)].map((match) => match[1].replaceAll('&amp;', '&')).find((value) => value.includes('/explorer?'));
	assert.ok(href, 'an explicit Explorer handoff must be available');
	const url = new URL(href, 'https://example.test');
	assert.equal(url.pathname, '/review-base/explorer');
	assert.equal(url.searchParams.get('country'), focus);
	assert.equal(url.searchParams.get('cluster'), buildTrajectoryModel(data).membership.get(focus));
	assert.equal(url.searchParams.get('view'), 'trajectories');
	assert.equal(url.searchParams.get('basis'), 'change');
	assert.equal(url.searchParams.get('year'), '2025');
	assert.deepEqual(url.searchParams.get('compare').split('|'), [focus, 'Philippines', 'Nepal']);
});

test('PatternStory leaves incomplete countries unclassified while retaining access to real patterns', () => {
	const html = renderPattern('Taiwan Province of China').replaceAll(/<!--.*?-->/g, '');
	assert.match(html, /Taiwan remains unclassified/);
	assert.ok(!html.includes('Your country’s pattern'), 'an incomplete country must not receive a membership badge');
	assert.equal((html.match(/class="pattern-choice/g) ?? []).length, 4);
	assert.match(html, /127 countries have both measures in all 14 windows; 40 incomplete series are unclassified/);
	assert.doesNotMatch(html, /\b(?:NaN|Infinity)\b/);
});

test('the default story pairs Costa Rica and Argentina and recomputes the takeaway with the window', () => {
	const origin = data.countries.find(c => c.whrName === 'Costa Rica');
	const { peer, year, basis } = story.startingPair(origin, data.countries);
	assert.equal(peer.whrName, 'Argentina');
	assert.equal(year, 2025);
	assert.equal(basis, 'income');
	assert.match(story.pairInsight(origin, peer, year), /\$90\. Costa Rica scores 1\.01 points higher/);
	assert.match(story.pairInsight(origin, peer, 2018), /Costa Rica has \$5,290 less GDP per person but scores/);
	assert.match(story.pairInsight(origin, peer, 2013), /No survey observation/);
});

test('every initial comparison uses two different countries and the same survey window', () => {
	for (const origin of data.countries) {
		const { peer, year, basis } = story.startingPair(origin, data.countries);
		assert.notEqual(origin.whrName, peer.whrName);
		const a = atYear(origin, year), b = atYear(peer, year);
		assert.ok(Number.isFinite(a.ladder) && Number.isFinite(b.ladder));
		if (basis === 'income') {
			assert.ok(a.gdp > 0 && b.gdp > 0);
			const distance = Math.abs(Math.log(b.gdp / a.gdp));
			for (const other of data.countries) {
				const gdp = atYear(other, year)?.gdp;
				if (other !== origin && gdp > 0) assert.ok(distance <= Math.abs(Math.log(gdp / a.gdp)));
			}
		}
		if (origin.whrName === 'Angola') assert.equal(year, 2017);
		if (origin.name === 'Taiwan') {
			assert.equal(basis, 'region');
			assert.equal(origin.region, peer.region);
			assert.match(story.pairInsight(origin, peer, year), /GDP comparison is unavailable/);
		}
		assert.doesNotMatch(story.pairInsight(origin, peer, year), /NaN|undefined|Infinity/);
	}
});

test('a story with no shared observation stays unpaired and scores of zero remain valid', () => {
	const a = country('A', [point(2025, null, 0)]);
	const b = country('B', [point(2022, 1200, 5)]);
	const c = country('C', [point(2025, 1200, 0)]);
	assert.equal(story.startingPair(a, [a,b]), null);
	assert.equal(story.startingPair(a, [a,b,c]).peer, c);
	assert.match(story.pairInsight(a,c,2025), /GDP comparison is unavailable\. The happiness scores are equal/);
});

test('PatternStory renders the four linked summaries, the selected group and its evidence before interaction', () => {
	const html = renderPattern('Costa Rica').replaceAll(/<!--.*?-->/g, '');
	const model = buildTrajectoryModel(data);
	const home = model.clusters.find(g => g.id === model.membership.get('Costa Rica'));
	assert.match(html,/Median GDP per person rose in 4 of 4 groups. Median happiness rose in 2/);
	assert.ok(html.includes(home.label));
	assert.ok(html.includes('Costa Rica versus the group median'));
	assert.ok(html.includes('Final happiness changes of ' + home.members.length + ' countries'));
	assert.match(html, /Middle 50%/);
});

test('each pattern explains its trajectory with a visible observation about that group', () => {
	const groups = buildTrajectoryModel(data).clusters;
	const notes = groups.map(group => {
		const page = renderPattern(group.members[0].country.whrName).replaceAll(/<!--.*?-->/g, '');
		return page.match(/<p class="group-story[^"]*">([^<]+)<\/p>/)?.[1];
	});
	assert.match(notes[0], /every later window/i);
	assert.match(notes[1], /−0\.37 points in 2020–22/);
	assert.match(notes[2], /26\.7% vs\. 54\.5%/);
	assert.match(notes[3], /Every country ended with a higher happiness score/);
});

test('the narrative and median guides use the same paired sample for every survey window', () => {
	function median(values) {
		const sorted = values.toSorted((a,b) => a-b);
		return (sorted[Math.floor((sorted.length-1)/2)] + sorted[Math.floor(sorted.length/2)]) / 2;
	}
	for (const year of data.years) {
		const {points, medianGdp, medianLadder} = pairedSurveyWindow(data.countries, year);
		const sample = data.countries.flatMap(c => c.series.filter(p =>
			p.y === year && Number.isFinite(p.gdp) && p.gdp > 0 && Number.isFinite(p.ladder)
		));
		assert.equal(points.length, sample.length);
		close(medianGdp, median(sample.map(p => p.gdp)));
		close(medianLadder, median(sample.map(p => p.ladder)));
	}
	const latest = pairedSurveyWindow(data.countries, SNAPSHOT_YEAR);
	assert.equal(latest.points.length, 144);
	assert.equal(latest.medianGdp, 17677);
	close(latest.medianLadder, 5.938);
	const focus = latest.points.find(p => p.country.name === 'Costa Rica');
	assert.equal((focus.gdp/latest.medianGdp).toFixed(1), '1.5');
	assert.equal((focus.ladder-latest.medianLadder).toFixed(2), '1.50');
});

test('missing data do not add median lines or move another window into the story', () => {
	const series = [
		country('No GDP', [point(2025,null,9), point(2024,4000,7)]),
		country('No score', [point(2025,2000,null)]),
		country('Invalid', [point(2025,Infinity,5)]),
		country('Valid zero score', [point(2025,1000,0)])
	];
	const window = pairedSurveyWindow(series, 2025);
	assert.deepEqual(window.points.map(p => p.country.name), ['Valid zero score']);
	assert.equal(window.medianGdp, 1000);
	assert.equal(window.medianLadder, 0);
	assert.deepEqual(pairedSurveyWindow(series, 2023), {points: [], medianGdp: null, medianLadder: null});
});

test('Country paths offers four groups and shows one linked plot for the active group', () => {
	const model = buildTrajectoryModel(data);
	for (const group of model.clusters) {
		const focus = group.members[0].country;
		const html = renderPattern(focus.whrName, data, true);
		assert.equal((html.match(/class="path-choice/g) ?? []).length, 4);
		assert.equal((html.match(/class="active-pattern/g) ?? []).length, 1);
		assert.equal((html.match(/class="member-path\b/g) ?? []).length, group.members.length);
		assert.equal((html.match(/class="selected-country/g) ?? []).length, 1);
		assert.equal((html.match(/class="average-path/g) ?? []).length, 1);
		assert.match(html, /GDP per person growth/);
		assert.ok(html.includes(focus.name + ' versus the group median'));
		assert.ok(renderPattern(focus.whrName).includes(focus.name + ' versus the group median'));
		assert.doesNotMatch(html, /\b(?:NaN|Infinity|undefined)\b/);
	}
});

test('an unclassified country has no highlighted home path in any group', () => {
	const html = renderPattern('Taiwan Province of China', data, true);
	assert.match(html, /remains unclassified/);
	assert.doesNotMatch(html, /class="(?:selected-country|home-key)/);
	assert.match(html, /class="inspected-path/);
	assert.match(html, /class="average-path/);
});
