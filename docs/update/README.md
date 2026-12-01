# Country Stories: interface update

A six-page, English, landscape PDF for the CSCI 5609 project team. It introduces the accepted country-jar interface and the analytical features it retains. This is a new update deck, not a replacement or revision of the team's earlier FP2 slides.

- `CSCI5609_Country_Stories.pdf`: shareable presentation
- `build_update_pdf.py`: reproducible ReportLab source
- `assets/`: three desktop screenshots and a snapshot of the actual trajectory model
- `rendered/`: page images used for visual QA; optional to commit

## Rebuild

Requires Python 3 and ReportLab (`python3 -m pip install reportlab`).

```sh
python3 build_update_pdf.py
```

Optional flags: `--output /path/update.pdf`, `--repo URL`, `--site URL`.
The script embeds Arial and Georgia on macOS when those system fonts are available; otherwise it uses PDF standard fonts. It makes no network requests.

Render with Poppler for review:

```sh
pdftoppm -r 120 -png CSCI5609_Country_Stories.pdf rendered/page
```

The included screenshot assets were captured from the reviewed local desktop demo. The plots on page 5 are vector renderings of the real model in `src/lib/explorer/trajectories.ts`. They share GDP-change and happiness-change scales. The snapshot contains 127 complete series in 14 observed survey windows and 40 unclassified, incomplete series. Four groups contain 42, 19, 39, and 27 countries.

The model uses baseline-relative log GDP ratios and happiness-point changes, scaled by pooled standard deviations; k-means uses 32 deterministic starts. Group summaries are exploratory, not causal or statistically optimal clusters. No missing values are imputed. The slide text reflects these limits.

Source interface: `src/routes/journey/+page.svelte`, `src/lib/journey/`, and `src/lib/explorer/`.
Project lineage: https://github.com/shuyugan/CSCI5609_Direct_Labels . Original team: Han Wu, Muhammad Shakil, Shuyu Gan, and William Walker.

Publication targets (verify before distribution):
- https://hanwu-jet.github.io/CSCI5609_Country_Stories/journey
- https://github.com/hanwu-jet/CSCI5609_Country_Stories

Quality checks: all six pages rendered with Poppler and inspected; PDF text extracted with pypdf; hyperlinks included. PDF is approximately 350 KB.
