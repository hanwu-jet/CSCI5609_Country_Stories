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
