import type { Country, Profile } from '../explorer/types';

// Keep the question, the chart spoke and the country metric in the same order.
export const factors = [
	{
		key: 'c_social', label: 'Social support', color: '#16A18F', ink: '#107566',
		question: 'How important is it to you to have people you can count on in times of trouble?'
	},
	{
		key: 'c_freedom', label: 'Freedom', color: '#D99A1E', ink: '#905F06',
		question: 'How important is it to you to have the freedom to choose what you do with your life?'
	},
	{
		key: 'c_generosity', label: 'Generosity', color: '#EB6834', ink: '#B24921',
		question: 'How important is it to you to give to others, such as donating to charity?'
	},
	{
		key: 'c_trust', label: 'Low corruption', color: '#8A79BD', ink: '#68539D',
		question: 'How important is it to you to live in a country where government and business are free of corruption?'
	},
	{
		key: 'c_health', label: 'Healthy life', color: '#7BBF35', ink: '#4B7520',
		question: 'How important is it to you to be healthy enough to do the things people your age normally can?'
	}
] as const satisfies readonly { key: keyof Profile; label: string; color: string; ink: string; question: string }[];

// The same normalized root-mean-square distance used by the original survey.
// The visitor's own glyph is scored directly, even if country data is unavailable.
export function matchCountries(countries: Country[], answers: number[]) {
	if (answers.length !== factors.length) return [];
	const maxima = factors.map(({ key }) => Math.max(0, ...countries.map(c => c.avg?.[key] ?? 0)));
	return countries.flatMap(country => {
		const normalized: number[] = [];
		for (const [i, { key }] of factors.entries()) {
			const value = country.avg?.[key];
			if (value == null || maxima[i] <= 0) return [];
			normalized.push(value / maxima[i]);
		}
		const squared = normalized.reduce((sum, value, i) => sum + (value - answers[i] / 10) ** 2, 0);
		return [{ country, scores: normalized.map(value => 10 * value), distance: Math.sqrt(squared / factors.length) }];
	}).sort((a, b) => a.distance - b.distance || a.country.name.localeCompare(b.country.name)).slice(0, 3);
}
