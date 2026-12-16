import type { Country, Point } from '../explorer/types';

export const SNAPSHOT_YEAR = 2025;
export const atYear = (country: Country | null | undefined, year = SNAPSHOT_YEAR): Point | undefined => country?.series.find(p => p.y === year);
export const dollars = (value: number | null | undefined) => value != null && Number.isFinite(value) ? `$${Math.round(value).toLocaleString('en-US')}` : 'Not available';
export const score = (value: number | null | undefined) => value != null && Number.isFinite(value) ? value.toFixed(2) : 'Not available';
export const signed = (value: number, digits = 2) => `${value >= 0 ? '+' : '−'}${Math.abs(value).toFixed(digits)}`;

export function trajectorySummary(country: Country) {
	const paired = country.series.filter(p => p.gdp != null && Number.isFinite(p.gdp) && p.gdp > 0 && Number.isFinite(p.ladder)).sort((a, b) => a.y - b.y);
	if (paired.length < 2) return null;
	const first = paired[0], last = paired.at(-1)!;
	return { first, last, gdpChange: (last.gdp! / first.gdp! - 1) * 100, happinessChange: last.ladder - first.ladder };
}

/** Recommend one income neighbour, without using happiness to choose it. */
export function incomeNeighbour(country: Country, countries: Country[], year = SNAPSHOT_YEAR) {
	const origin = atYear(country, year);
	if (!origin?.gdp || !Number.isFinite(origin.gdp) || origin.gdp <= 0) return null;
	return countries.filter(c => c.whrName !== country.whrName && Number.isFinite(atYear(c, year)?.gdp) && (atYear(c, year)?.gdp ?? 0) > 0)
		.sort((a, b) => Math.abs(Math.log(atYear(a, year)!.gdp! / origin.gdp!)) - Math.abs(Math.log(atYear(b, year)!.gdp! / origin.gdp!)) || a.name.localeCompare(b.name))[0] ?? null;
}

/** Prefer the latest window with GDP. Never mix observations from different windows. */
export function startingPair(country: Country, countries: Country[]) {
	const windows = country.series.filter(p => Number.isFinite(p.ladder)).sort((a, b) => b.y - a.y);
	for (const p of windows) {
		const peer = incomeNeighbour(country, countries.filter(c => Number.isFinite(atYear(c, p.y)?.ladder)), p.y);
		if (peer) return { peer, year: p.y, basis: 'income' as const };
	}
	// Some countries have survey scores but no GDP at any date. Use a regional
	// peer for the outcome only and make that different basis explicit.
	for (const p of windows) {
		const peers = countries.filter(c => c.whrName !== country.whrName && Number.isFinite(atYear(c, p.y)?.ladder));
		const regional = peers.find(c => c.region === country.region);
		const peer = regional ?? peers[0];
		if (peer) return { peer, year: p.y, basis: regional ? 'region' as const : 'survey' as const };
	}
	return null;
}

export function pairInsight(a: Country, b: Country, year: number) {
	const left = atYear(a, year), right = atYear(b, year);
	if (!left || !right) {
		const absent = [!left && a.name, !right && b.name].filter(Boolean).join(' and ');
		return `No survey observation for ${absent} in this window. Try another date on the timeline.`;
	}
	const difference = left.ladder - right.ladder;
	const winner = difference > 0 ? a : b;
	const scoreGap = Math.abs(difference);
	const scoreText = !difference ? 'The happiness scores are equal.'
		: `${winner.name} scores ${scoreGap < .005 ? 'less than 0.01' : score(scoreGap)} points higher in happiness.`;
	if (!left.gdp || !right.gdp) return `The GDP comparison is unavailable. ${scoreText}`;
	const gap = Math.abs(left.gdp - right.gdp);
	const close = gap <= .05 * Math.min(left.gdp, right.gdp);
	if (close) return `GDP per person differs by ${dollars(gap)}. ${scoreText}`;
	const richer = left.gdp > right.gdp ? a : b;
	if (difference === 0) return `${richer.name} leads by ${dollars(gap)} per person. ${scoreText}`;
	const same = winner === richer;
	return `${winner.name} has ${dollars(gap)} ${same ? 'more' : 'less'} GDP per person ${same ? 'and' : 'but'} scores ${scoreGap < .005 ? 'less than 0.01' : score(scoreGap)} points higher in happiness.`;
}
