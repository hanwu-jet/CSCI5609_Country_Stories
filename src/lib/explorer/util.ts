import * as d3 from 'd3';
import type { Axis, Country, Half, Point } from './types';

// Same encoding as our FP1 slides: blue = poorer half of countries by income, orange = richer half.
export const HALF_COLOR: Record<Half, string> = { poorer: '#2A78D6', richer: '#EB6834' };
export const NEUTRAL = '#A0AEC0';
export const OUTCOME_COLOR = { happier: '#1F9D6B', less: '#E5484D', poorer: '#A0AEC0' } as const;

// Happiness keeps the yellow-green scale of the team's first map; income uses oranges, the color of the richer half.
const ramp = (f: (t: number) => string, lo: number, hi: number) => (t: number) => f(lo + (hi - lo) * t);
const happyT = ramp(d3.interpolateYlGn, 0.1, 1);
const gdpT = ramp(d3.interpolateOranges, 0.12, 0.95);
export const HAPPY_STOPS = d3.range(0, 1.0001, 0.2).map(happyT);
export const GDP_STOPS = d3.range(0, 1.0001, 0.2).map(gdpT);
export const happyColor = d3.scaleSequential(happyT).domain([2.5, 7.8]).clamp(true);
export const gdpColor = d3.scaleSequentialLog(gdpT).domain([800, 120000]).clamp(true);

export const money = (v: number) =>
	v >= 1000
		? `$${v % 1000 === 0 || v >= 10000 ? Math.round(v / 1000) : (v / 1000).toFixed(1)}k`
		: `$${Math.round(v)}`;
export const people = (v: number) =>
	v >= 1e9
		? `${(v / 1e9).toFixed(2)} billion`
		: v >= 1e6
			? `${(v / 1e6).toFixed(1)} million`
			: `${Math.round(v / 1e3)} thousand`;
export const num = (d = 2) => (v: number) => v.toFixed(d);
export const signed = (v: number, d = 2) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(d)}`;

/** WHR "year" is the last year of a 3-year survey window. */
export const windowLabel = (y: number) => `${y - 2}–${String(y).slice(2)}`;

export const pointAt = (c: Country, year: number): Point | undefined => c.series.find((s) => s.y === year);

/** Use the same set of observed countries for the scatterplot and both medians. */
export function pairedSurveyWindow(countries: Country[], year: number) {
	const points = countries.flatMap(country => {
		const p = pointAt(country, year);
		if (!p || p.gdp == null || !Number.isFinite(p.gdp) || p.gdp <= 0 || !Number.isFinite(p.ladder)) return [];
		return [{ country, gdp: p.gdp, ladder: p.ladder }];
	});
	return {
		points,
		medianGdp: d3.median(points, p => p.gdp) ?? null,
		medianLadder: d3.median(points, p => p.ladder) ?? null
	};
}

export const colorOf = (c: Country) => (c.half ? HALF_COLOR[c.half] : NEUTRAL);

export const outcomeOf = (c: Country): keyof typeof OUTCOME_COLOR | null =>
	!c.change ? null : c.change.gdpPct <= 0 ? 'poorer' : c.change.ladder >= 0 ? 'happier' : 'less';

// `label` may contain "\n": the parallel-coordinate axes print it on two lines
export const AXES: Axis[] = [
	{ key: 'ladder', label: 'Life\nevaluation', source: '0–10', group: 'whr', format: num(1) },
	{ key: 'gdp', label: 'GDP per\ncapita', source: 'World Bank', group: 'context', log: true, format: money },
	{ key: 'c_social', label: 'Social\nsupport', source: 'WHR factor', group: 'whr', format: num(1) },
	{ key: 'c_freedom', label: 'Freedom', source: 'WHR factor', group: 'whr', format: num(1) },
	{ key: 'c_health', label: 'Healthy\nlife', source: 'WHR factor', group: 'whr', format: num(1) },
	{ key: 'c_trust', label: 'Low\ncorruption', source: 'WHR factor', group: 'whr', format: num(1) },
	{ key: 'c_generosity', label: 'Generosity', source: 'WHR factor', group: 'whr', format: num(1) },
	{ key: 'homicide', label: 'Homicides', source: 'per 100k', group: 'context', log: true, format: (v) => (v < 10 ? v.toFixed(1) : v.toFixed(0)) },
	{ key: 'fertility', label: 'Births', source: 'per woman', group: 'context', format: num(1) },
	{ key: 'gini', label: 'Inequality', source: 'Gini index', group: 'context', format: num(0) }
];
export const axisName = (a: Axis) => a.label.replace('\n', ' ');

export const valueOf = (c: Country, key: Axis['key']): number | null => {
	const v = c.avg?.[key];
	return v == null || !Number.isFinite(v) ? null : key === 'homicide' ? Math.max(v, 0.1) : v;
};

/** countries that keep a label in the scatter so readers can orient themselves */
export const ANCHORS = ['Finland', 'United States', 'China', 'India', 'Afghanistan', 'Costa Rica'];
