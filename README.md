# Country Stories · Money & Happiness

CSCI 5609 visualization project update. Pick a country from a jar of glass marbles, then follow its income and happiness through time.

**Website:** https://hanwu-jet.github.io/CSCI5609_Country_Stories/journey  
**Update PDF:** [Country Stories: design and demo walkthrough](docs/update/CSCI5609_Country_Stories.pdf)

This independent review repository builds on [the team’s original Direct Labels project](https://github.com/shuyugan/CSCI5609_Direct_Labels). Original project credits: Han Wu, Muhammad Shakil, Shuyu Gan, William Walker. This release does not replace or modify that repository.

## Try the demo

Open the website in a desktop browser. Search **India**, choose it, then click **Follow its story**. Scroll through the chapters or select **Through time** on the progress bar. The same marble enters the scatterplot and the happiness timeline. Pause playback or move the survey-window slider at any time.

- A quieter opening reveals one country before showing more analysis.
- Marble area represents log GDP per capita; color represents life evaluation. Etched flag patterns help identify countries without introducing national colors.
- Sweep across the jar to scatter marbles in the direction of travel. Faster sweeps send them farther and pass momentum to neighbors. Pause to read a country or drag to rearrange it. Position and motion do not encode data.
- Country comparisons, exploratory trajectory clusters, factor glyphs, and Draw the Ending remain available.
- Missing observations stay missing. Chart markers have fixed size; their positions encode values. Reduced-motion preferences skip the flights.

### FP4 walkthrough

1. Scroll down from the jar to follow Costa Rica without choosing a country. The default comparison is Argentina, its closest GDP-per-person match by proportional distance in the 2023–25 window.
2. Open `/journey#comparison`. Move over a timeline to preview a survey window, then click to hold it. The scatterplot, both histories, the two gaps and the median guides update together. The earlier snapshot summary stays at 2023–25. Click a background dot to compare that country at the same date. The timeline slider and country menu are keyboard alternatives.
3. Open `/journey#patterns`. Pick a row in **Group trends** or switch to **Country paths** (`/journey?patterns=paths#patterns`) to inspect one group at a time. Pick one of the four groups above the plot. The axes stay fixed across groups. The purple path marks your original country when it belongs to that group. Hover a path to preview a country, then click to keep it selected across both views. Hover a dot or choose a country from the menu to compare its happiness change with the group median and middle 50%. The four groups include 127 complete histories. Forty countries lack at least one paired window and remain unclassified.
4. In `/explorer?view=trajectories&basis=change`, add up to six countries. Hover a path or factor glyph to locate its counterpart. Turn on **All paths** for context.

### Try the country survey

On the jar page, choose **Take the country survey** to see the gestures. **Start camera** requests camera access. Raise or lower an open palm to change the score, then hold a thumbs-up for 0.8 seconds to save. Open your hand again before the next answer. **Use slider instead** works without a camera.

Each saved answer adds one point to your glyph. After five answers, choose one of the three closest country profiles to return to the jar. Hand tracking loads MediaPipe from jsDelivr and runs in the browser. The survey does not record video.

## Repository guide

- `src/`: SvelteKit + D3 website, including Journey, Explorer, and bonus activities.
- `static/data/`: prepared project datasets; `static/flags/`: flag patterns, attribution, and license.
- `tests/`: data, layout, interaction-physics, and trajectory-grouping checks.
- `docs/update/`: update PDF, screenshots, and a reproducible PDF generator.
- `docs/`: earlier design notes, retained as historical context.
- `.github/workflows/pages.yml`: checks, build, and GitHub Pages deployment.

| Route | Content |
| --- | --- |
| `/journey` | Country marbles and the guided story (start here) |
| `/explorer` | Linked analytical views, comparisons, patterns, and glyphs |
| `/bonus` | Draw the Ending and other prediction activities |
| `/` | Original world map |

## Run locally

Use Node.js 22.17 or newer.

```sh
git clone https://github.com/hanwu-jet/CSCI5609_Country_Stories.git
cd CSCI5609_Country_Stories
npm install
npm run dev
```

Open http://localhost:5173/journey.

```sh
npm run check
npm test
npm run build
```

## Publish

GitHub Pages is configured to use **GitHub Actions**. Pushing to `main` runs checks and publishes the site. The workflow sets `BASE_PATH=/CSCI5609_Country_Stories` so assets and deep links work under the repository URL. You can also run the Pages workflow manually from the Actions tab.

For a local preview of the Pages build:

```sh
BASE_PATH=/CSCI5609_Country_Stories npm run build
npm run preview
```

Open the displayed local URL with `/CSCI5609_Country_Stories/journey` appended.

## Data and interpretation

The existing dataset includes 167 countries and 14 overlapping survey windows labeled by their end year (2011–2025). GDP per capita uses purchasing-power-adjusted dollars; life evaluation uses a 0–10 scale. The latest window has 144 countries with both measures. The trajectory grouping uses relative changes across complete observed windows; it is exploratory, not a causal or confirmatory analysis. See the in-app measurement notes and `docs/trajectory-demo.md` for details.

Data sources remain the team’s World Happiness Report and World Bank preparation. The original map retains its existing external GeoJSON source. Flag geometry derives from `lipis/flag-icons`; its MIT license and detailed attribution are in `static/flags/`. No new blanket license is asserted over the original group project.

## Sources
- Life evaluation (happiness) scores and the six factor contributions: World Happiness Report 2026, data for Figure 2.1 (3-year averages, survey windows 2009–2011 to 2023–2025). https://files.worldhappiness.report/WHR26_Data_Figure_2.1.xlsx
Helliwell, J. F., Layard, R., Sachs, J. D., De Neve, J.-E., Aknin, L. B., & Wang, S. (Eds.). (2026). World Happiness Report 2026. University of Oxford: Wellbeing Research Centre.
The life evaluations come from the Gallup World Poll (Cantril ladder, 0–10). We used the scores as published in the WHR, not Gallup's raw survey data.
- GDP per capita: World Bank, World Development Indicators, GDP per capita, PPP (constant 2021 international $), indicator NY.GDP.PCAP.PP.KD. https://data.worldbank.org/indicator/NY.GDP.PCAP.PP.KD (accessed October 2026)
- Population: World Bank, World Development Indicators, SP.POP.TOTL. https://data.worldbank.org/indicator/SP.POP.TOTL
- Region and income group: World Bank country classifications, from the World Bank API. https://api.worldbank.org/v2/country
- 2015–2019 scores for the original map: World Happiness Report dataset on Kaggle (Sustainable Development Solutions Network). https://www.kaggle.com/datasets/unsdsn/world-happiness
- Map outlines: original map from datasets/geo-countries (based on Natural Earth), https://github.com/datasets/geo-countries. Globe from Natural Earth 1:110m Admin 0 Countries, https://github.com/nvkelso/natural-earth-vector. Natural Earth data is in the public domain.
- Flags: lipis/flag-icons, MIT License, https://github.com/lipis/flag-icons
- Hand tracking: MediaPipe Hands
