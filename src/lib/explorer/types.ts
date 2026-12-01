export type Point = {
	y: number;
	ladder: number;
	lo: number | null;
	hi: number | null;
	gdp: number | null;
	pop: number | null;
	rank: number;
};

export type Profile = {
	ladder: number;
	gdp: number;
	pop: number;
	c_gdp: number | null;
	c_social: number | null;
	c_health: number | null;
	c_freedom: number | null;
	c_generosity: number | null;
	c_trust: number | null;
	homicide: number | null;
	fertility: number | null;
	gini: number | null;
	unemployment: number | null;
	urban: number | null;
};

export type Half = 'poorer' | 'richer';

export type Country = {
	iso3: string | null;
	/** key into static/data/world.json */
	geo: string | null;
	name: string;
	whrName: string;
	region: string;
	income: string | null;
	series: Point[];
	half?: Half;
	avg?: Profile;
	change?: { gdpPct: number; ladder: number };
};

export type Fit = { a: number; b: number; min: number; max: number };

export type ExplorerData = {
	source: string;
	years: number[];
	medianGdp: number;
	fits: { all: Fit; poorer: Fit; richer: Fit };
	regions: string[];
	kaggleAlias: Record<string, string>;
	countries: Country[];
};

export type WorldFeature = {
	type: 'Feature';
	properties: { code: string; name: string; small?: boolean };
	geometry: { type: string; coordinates: unknown };
};
export type World = { type: 'FeatureCollection'; features: WorldFeature[] };

export type Axis = {
	key: keyof Profile;
	label: string;
	source: string;
	group: 'whr' | 'context';
	log?: boolean;
	format: (v: number) => string;
};
