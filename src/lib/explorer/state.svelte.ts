/**
 * One selection state shared by every linked view. Any view (including the world map on `/`)
 * can import `explorer` and set `explorer.selected` to a country's WHR name to join the linking.
 */
class ExplorerState {
	/** WHR 2026 name of the selected country */
	selected = $state<string | null>(null);
	hovered = $state<string | null>(null);
	/** last year of the 3-year survey window shown */
	year = $state(2025);
	logX = $state(true);
	mapMetric = $state<'ladder' | 'gdp'>('ladder');
	/** the world map as a globe (spin and zoom) or flat (pan and zoom) */
	mapMode = $state<'globe' | 'flat'>('globe');
	/** highlighted region, or null for all */
	region = $state<string | null>(null);
	/** profile-chart filters: axis key -> [min, max] in data units */
	brushes = $state<Record<string, [number, number]>>({});
	playing = $state(false);
	/** Persistent comparison set, shared by trajectories and factor glyphs. */
	compared = $state<string[]>(['China', 'India', 'Costa Rica']);
	cluster = $state<string | null>(null);
	relativeTrajectories = $state(false);

	toggleCompare(name: string) {
		if (this.compared.includes(name)) this.compared = this.compared.filter((n) => n !== name);
		else if (this.compared.length < 6) this.compared = [...this.compared, name];
	}


	removeFilter(key: string) {
		const { [key]: _drop, ...rest } = this.brushes;
		this.brushes = rest;
	}

	clearFilters() {
		this.brushes = {};
		this.region = null;
		this.cluster = null;
	}
}

export const explorer = new ExplorerState();
