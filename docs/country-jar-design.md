> Historical design notes. Local-only and unpublished status statements below describe the earlier review phase. See the repository README and docs/update for the current release.

# A world in a jar

Local review branch: `codex/country-jar-story`, based on the earlier bonus demo (`a419f60`). Entry: `/journey`. No publication or upstream merge is part of this demo.

## The change in experience

The opening offers one object and one question. It contains 167 country marbles, a search field, a random choice, and a stir interaction. There are no charts, analysis tabs, cluster cards, factor panels, or multi-country filters before a country is selected.

Picking a country reveals a compact ticket. The reader can follow it or continue browsing. The subsequent vertical story contains:

1. **Meet** — two exact snapshot values and one GDP/happiness scatterplot showing the country in context.
2. **Through time** — paired GDP and happiness time plots, a shared survey-window control, and playback. Both plots remain together on desktop.
3. **Compare** — deliberately choose a second country; compare its temporal paths or its same-window position. The suggested income neighbour is chosen solely by the smallest absolute log GDP ratio. Optional factor glyphs are disclosed on demand.
4. **Patterns** — the existing full-path clustering, presented as four common-scale small multiples with only the selected group's summary expanded. Representative countries lead back to comparison.
5. **Continue** — the full Explorer retains six-country comparisons, trajectory change mode, map, parallel coordinates and filters. The bonus link opens Draw the Ending directly.

A persistent country/chapter strip appears only after entering the story. It preserves context and provides shortcuts without bringing all controls onto the opening screen. The new entry is separate from the retained existing routes.

## Encoding and integrity

- A marble represents a country, not a person or population count.
- Marble **area is affine in log GDP per capita**, using a fixed $700–$170,000 PPP range. Equal income ratios produce equal area increments; area is not proportional to raw GDP. The compressed size range keeps smaller economies selectable.
- Color is continuous Viridis, fixed from 1 to 8.5 life-evaluation points; the underlying measure runs from 0 to 10. Specular highlights provide a glass-object metaphor. Exact numbers appear on hover, keyboard focus, and selection.
- Position, motion, stirring and packing have no statistical meaning. No country is removed by stirring.
- The jar uses only the 2025 record, representing the 2023–25 survey window. 147 countries have happiness, 144 have paired GDP/happiness, 20 have no observation, and 3 have happiness without GDP. Gray marks unavailable happiness; a dashed outline marks unavailable GDP. No earlier values are carried forward.
- Time plots use original records, visible missing-window gaps and fixed 0–10 happiness axes. Comparisons share scales. Years label the end of overlapping survey windows, not independent annual happiness measurements.
- Existing clusters are unchanged: 127 complete countries, 14 available windows, 4 exploratory k-means groups. The 40 incomplete series remain unclassified. Group names describe medians, not every member. Selected-group representatives are real countries nearest its centroid under the original standardized full-path metric.
- Factor glyphs use the existing fixed 2019–25 WHR model-contribution averages. In the guided story they are read-only, so the chosen primary/peer state remains controlled by the story.
- Observational relationships and descriptive clusters do not establish causation.

## Inspiration

- [The Pour-igin of Species](https://pudding.cool/2025/04/wine-animals/): selecting a tangible object before inspecting its quantitative context.
- [Why the super rich are inevitable](https://pudding.cool/2022/12/yard-sale/): explaining one mechanism at a time, then widening the scope. Its economic simulation is not incorporated into this project.
- [30 minutes with a stranger](https://pudding.cool/2025/06/hello-stranger/): entering through a specific pair before exploring the larger collection.

These inspired the sequence and interaction approach. The jar artwork and country interaction are original SVG/code, and all observations remain the project's existing data.

## Accessibility and restraint

The jar has one keyboard tab stop, arrow-key country navigation and Enter/Space selection. Search is an alternate route to every country. Vertical touch gestures preserve page scrolling; horizontal dragging can move marbles. Motion settles instead of looping and respects reduced-motion settings. The site uses no forced scroll locking. Essential values and missing-data states are available as text, not only color.

## Local run

Use the project's existing Node requirement (22.17 or later). Install dependencies with `npm ci`, then `npm run dev -- --host 127.0.0.1 --port 5176 --strictPort` and open `/journey`. A production preview can use `npm run build` followed by `npm run preview -- --host 127.0.0.1 --port 5176 --strictPort`.

## Validation

Checks: Svelte/TypeScript, production build, original trajectory tests, new story-data/SSR checks, and jar-layout invariants. Browser review covers country picking, search, chapter navigation, timeline playback, comparison modes, cluster selection, representative handoff, missing observations, read-only factor disclosure, keyboard use, desktop and narrow mobile layouts.

This is a functional interface prototype. Whether the new sequence reduces perceived overload or improves understanding has not yet been established by a user study.
