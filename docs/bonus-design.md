> Historical design notes. Local-only and unpublished status statements below describe the earlier review phase. See the repository README and docs/update for the current release.

# Bonus interactions: local review prototype

This prototype adds a short, playful route into the existing money-and-happiness data. Readers make a prediction, compare it with an observation, and can continue investigating the same countries in the Explorer. It is a separate review surface; the existing Explorer remains the analytical destination.

## Three ways in

### Gut Check

Three rounds hide country names and happiness scores while presenting GDP per capita. The reader chooses which of two anonymous countries has the higher life-evaluation score, then receives the names, both scores, and the comparison. The rounds use Costa Rica / United States, India / China, and Japan / Brazil, all from the window ending in 2025. They deliberately include both directions: the higher-income country does not always win, but sometimes does.

The question is a comparison of the recorded country averages, not a claim about every resident or a test of whether money causes happiness. Hidden information should also remain absent from accessible names and tooltips until the reveal.

### Draw the Ending

A country’s observed happiness history is shown through the window ending in 2018. Readers sketch or use keyboard-accessible range controls to predict the later observations, then reveal the actual continuation. India, China, and Costa Rica supply contrasting examples; an income-change clue provides context.

Any interpolation between the reader’s own marks describes their prediction, never an imputed observation. The observation line must retain missing-data gaps. The reported mean absolute error is a descriptive distance between a reader’s predicted happiness values and the available held-out values, not a validated forecasting assessment. Switching countries or resetting starts a new prediction.

### Surprise Deck

Six curated country-pair postcards invite readers to uncover another contrast. Each card combines country outlines, computed facts, small income and happiness histories, and a link back to comparison in the Explorer. An explicit collection count and shuffle provide lightweight progress and discovery; the set is curated rather than a representative random sample of countries.

The collection exists only for the current local session. Country outlines are orientation marks; independently fitted outlines should not imply equal land area. A locator for a small country must be distinguished from its boundary geometry.

## Interaction references

These are specific interaction references, not sources for our country data or economic conclusions. The source pages were read through their published page content and exposed controls; no artwork, code, photographs, or article prose was copied.

- [The Birthday Paradox Experiment](https://pudding.cool/2018/04/birthday-paradox/) asks a reader to commit to an estimate before revealing the result, then expands the explanation through more groups and trials. Gut Check and Draw the Ending adapt the predict–reveal–explain sequence. Our version does not collect readers’ birthdays or transmit their predictions.
- [Where in the USA is this?](https://pudding.cool/games/where/) describes five guesses and five photographs, revealing another photograph after each guess and using distance-based feedback. The transferable idea is a bounded discovery loop with clear progress and feedback; the bonus uses country data and locally rendered marks rather than its location photographs.
- [The Pour-igin of Species](https://pudding.cool/2025/04/wine-animals/) opens with a bottle choice under a budget, then jointly examines price and ratings and invites readers to change their comparison criteria. The bonus borrows the move from an intuitive choice to a two-measure comparison: income and life evaluation. Its animal illustrations, wine data, and judgments about value are not reused.

## What the evidence means

All country facts come from the repository’s existing `static/data/explorer.json`; map geometry comes from `static/data/world.json`. The recorded provenance is World Happiness Report 2026 Figure 2.1 data and World Bank WDI, cleaned by the team’s existing pipeline. The prototype adds no generated country measurements.

- GDP means GDP per capita in purchasing-power-parity terms, not an individual salary. Life evaluation uses the 0–10 scale.
- A year is the ending year of a three-year happiness survey window: 2025 means 2023–25. Adjacent windows overlap and are not independent annual samples. The supplied series also omit some ending years, so lines connect available observations rather than imply an observation for every calendar year.
- Same-window pairs use `series` values for the same ending year. A change between two specific windows is calculated from those exact `series` points. `country.change` must not be substituted: that field compares the project’s broader early and late period averages.
- Only available paired observations support a numerical comparison. Missing values must not become zero, guessed values, or silently substituted years. Country-level intervals can be shown as recorded; a rounded score difference alone should not be labeled statistically significant.
- Factors shown in the main Explorer are fixed 2019–25 model-contribution averages. They are not current-window survey answers and do not change with the timeline. Compare the same factor across countries; factors have different scales and their six contributions exclude the residual.
- The existing Explorer’s four trajectory groups use 127 complete country series; 40 incomplete countries are ungrouped. Those complete-case groups remain fixed when the year or filters change. The bonus’s curated pairs should not be described as a new clustering result.
- Association and selected counterexamples do not establish causation. An income clue is context for a guess, not a model that predicts how raising GDP would change happiness.

## Integration and review boundary

The bonus components receive the existing data through props and keep their game state locally. Switching between the three bonus activities preserves each activity’s progress; explicit reset controls start over, and changing the country in Draw the Ending clears that country-specific prediction. They should not alter the Explorer’s shared selection, comparison, year, or filters while a reader is playing. An explicit “Explore” link can transfer a country comparison through URL parameters after a reveal.

The `/bonus` route and its navigation entry belong to this separate local review worktree until acceptance. Publishing, pushing to a remote, merging, adding production navigation, and communicating with collaborators are separate decisions. The source data and original repository history should remain intact.

Before acceptance, verify keyboard-only play and reveal announcements, no premature answer disclosure, reset and task-switch behavior, missing-data fallbacks, reduced-motion behavior, and layout on a narrow screen. Validation results belong in the implementation review; this design note does not assert that every check has already passed.
