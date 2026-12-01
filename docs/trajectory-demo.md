> Historical design notes. Local-only and unpublished status statements below describe the earlier review phase. See the repository README and docs/update for the current release.

# Linked workspace and trajectory comparison demo

This local branch builds on `500b47f019131e0febf3e0f2b2fb5df87e010c2e` from `shuyugan/CSCI5609_Direct_Labels`.

## What changes

- The explorer uses a bounded desktop workspace. Map and scatter sit together, while a persistent evidence panel shows factor glyphs or country details. Analysis tabs retain country, year, region, brushes, and comparison state. Smaller screens use a readable stacked layout.
- Compare up to six trajectories with direct labels, a common income/happiness coordinate system, start/end markers, and a marker for the selected survey window. Switch between absolute values and changes from the first window. All available country paths provide context.
- Four exploratory trajectory clusters can highlight members across the map, scatter, profile axes and glyph panel. Cards show common-scale member paths, group averages, endpoint medians and the middle 50% of happiness changes.
- Six-spoke factor glyphs compare GDP, social support, healthy life, freedom, low corruption and generosity. Their scales are fixed across all country profiles. The exact-values disclosure includes raw contributions and scale maxima.

## Data and method

All data remain the repository's existing files; no country values were generated or modified. The 127 countries with paired GDP/happiness in all 14 available windows are grouped. The other 40 remain ungrouped; partial trajectories show available observations with gaps. Seven countries have no paired observations and cannot produce a trajectory.

Clustering is seeded k-means++ with k=4 and 32 starts, minimizing squared distance over the complete paths. Features are log GDP ratios and happiness-point changes relative to the first observed window. Each channel is divided by its pooled standard deviation. Results are independent of country order and remain fixed under year/region/profile filtering. No interpolation or extrapolation is used. This is exploratory grouping, not proof of causation or cluster significance. Complete-case selection may bias which patterns are represented.

The first/last year labels identify the end of the WHR three-year survey windows; these windows overlap. Cluster medians summarize endpoint change while cluster membership uses every available common window. Miniature group averages use geometric mean GDP growth and arithmetic mean happiness change.

Glyphs use fixed 2019–25 averages of WHR model contributions, not raw survey answers. Compare the same spoke across countries; each factor has a separate global maximum, so spoke lengths across different factors are not directly comparable. Missing values are distinct from zero. The year slider does not change these period-average profiles.

## Review sequence

1. Open `/explorer`: click a country on the map or scatter and confirm simultaneous linking.
2. Select **Compare trajectories**: China, India and Costa Rica provide an initial contrast. Add/remove countries, switch **Actual values / Change since 2011**, and change the survey window.
3. Click a pattern card; switch back to the overview and verify the same group stays highlighted.
4. Select **Ten measures**, drag along an axis, and inspect the pinned glyphs' filter status. Clear filters and resize the window to check brush alignment.
5. Open a glyph's exact-values disclosure or **Country details**. Copy a view link to preserve tab, year, country, comparison list, relative mode, projection, region, cluster and axis filters.

## Run and validate

Requires Node.js 22.17+ as in the original project.

```sh
npm ci
npm run dev
npm run check
npm test
npm run build
```

`npm run check` passes with zero errors and warnings; all 9 trajectory data tests pass; production build passes. Browser checks cover desktop (1366×768 and 1280×720), mobile (390×844), selection/year linking, six-country limit, cluster propagation, brush filtering/clearing, deep links, and route/playback cleanup. Supplemental method tables and long country details scroll within their panels; small screens stack panels vertically.

This branch is a local review candidate. Publishing, pushing, PR creation and merging remain separate user decisions.
