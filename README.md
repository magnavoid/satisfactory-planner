# Satisfactory factory planner

A browser-based production planner for [Satisfactory](https://www.satisfactorygame.com/). Pick the items you want to make and how many per minute, and it works out the machines, power, miners and raw resources needed. Surplus output, such as extra screws or iron rods, is shown as overflow storage.

Live site: https://magnavoid.github.io/satisfactory-planner/

This is an unofficial fan project. It is not affiliated with or endorsed by Coffee Stain Studios.

## Features

- The flow graph puts raw resources on the left and targets on the right. Each material has its own line color, listed in a legend above the graph, and every line has a label with the item and its rate per minute. Pipelines are dashed. Each node shows its machine count, clock speed and power draw. A table view lists the same plan.
- Hover a machine to light up its inputs and outputs, or hover a line or legend entry to follow one material. Click a line or legend entry to show only that material, and click it again to show everything.
- The Fit to screen button picks left to right or top to bottom, whichever shows the whole graph larger in your window, and sets the zoom to match. Nothing moves until you click it, and Reset view returns to the default.
- Click any node to swap its recipe between the standard one and any alternate. Everything recalculates.
- There are two sizing modes. Whole at 100% rounds machines up and runs them flat out, so extra output becomes overflow. Underclock rounds the count up and lowers the clock so output matches demand.
- Surplus items and byproducts get their own overflow nodes. Each shows how long a Storage Container or Industrial Storage takes to fill and how many sink points per minute the surplus is worth.
- Miners are counted by tier and node purity, total power is shown in MW, and a warning appears when a line is faster than the selected belt or pipe.
- 24 worked examples run from early-game iron to nuclear pasta, including side-by-side comparisons of alternate recipes.
- A reference tab lists every recipe (searchable), the hub tiers and milestones, MAM research, and Space Elevator phases, with a "Plan this phase" button.

## Running it

It is a static site. There is no build step.

```sh
python3 -m http.server 8000
# open http://localhost:8000
```

The page loads `data.json` and `presets.json` with `fetch`, so open it through a web server rather than as a `file://` URL.

### Hosting on GitHub Pages

Under **Settings → Pages**, set the source to the `main` branch and the root folder. All paths are relative, so it works under a project URL such as `https://<user>.github.io/<repo>/`.

## How it works

`solver.js` is a pure function with no DOM code, so it runs in the browser and in Node. It takes target rates and a recipe choice per item and works down from the targets:

1. Find the chosen recipe for each item, and order items so consumers are processed before their producers.
2. Size each machine group from demand: `machines = ceil(demand / (output per cycle × 60 / cycle time))`.
3. In whole mode, machines run at 100% and consume inputs at full capacity, so surplus carries down the chain. In underclock mode, `clock = need / machines`. Power is `base × clock^1.321928`.
4. Secondary recipe outputs are always surplus. Recipe loops, such as Recycled Plastic and Recycled Rubber together, are broken by treating the repeated item as an external input and showing a warning.

## Project layout

| Path | What it is |
| --- | --- |
| `index.html`, `style.css`, `app.js` | The interface |
| `solver.js` | The production solver |
| `data.json` | Recipes, items, machines, tiers, MAM and Space Elevator data (generated) |
| `presets.json` | The worked examples (generated) |
| `tools/` | Scripts that build the two JSON files, and the raw research they start from |

### Regenerating the data

```sh
python3 tools/merge.py        # merge the per-machine research files
python3 tools/build_data.py   # write data.json
node tools/gen_presets.js     # write presets.json (notes quote solver output)
node tools/test_solver.js     # check the solver against known numbers
```

`tools/research/` holds the raw research output, one JSON file per slice of the game. Fixes found while auditing it live in `tools/build_data.py`, not in those files. Presets refer to recipes by name, and `gen_presets.js` stops with an error if a name no longer matches.

## Data and accuracy

AI was used in the research phase of this project. Language-model agents read pages on [satisfactory.wiki.gg](https://satisfactory.wiki.gg/) and wrote the recipe, tier, research, power and resource data in `tools/research/`. The agents worked from page summaries, and several reported partial reads of long pages or tables they could not parse cleanly. I checked a sample against what I know of the game and audited the merged data for duplicates, naming mismatches and mis-flagged alternates. I did not verify every value in game. Use the numbers as a starting point and check any you depend on.

Known weak spots:

- Stack sizes are best-effort. Items without a listed size default to 100.
- Power for the Particle Accelerator, Quantum Encoder and Converter is a midpoint, because it varies by recipe.
- A few endgame recipes, such as Dark Matter Crystal and Excited Photonic Matter, were flagged uncertain by the agents that gathered them.
- Somersloop and Power Shard effects are not modelled. Clock speed is the only power adjustment.
- Byproducts always go to overflow. They are not fed back into other machines.

If you find a wrong value, fix it in `tools/research/` or `tools/build_data.py` and regenerate.

## Credits

- Recipe and game data comes from [Satisfactory Wiki](https://satisfactory.wiki.gg/). Its text is licensed under CC BY-SA. Check the wiki's current terms if you reuse the data.
- *Satisfactory* and its names and content belong to Coffee Stain Studios.
- Fonts: Barlow Condensed and IBM Plex, loaded from Google Fonts under the SIL Open Font License.

## License

The code is released under the [MIT License](LICENSE). The game data is not covered by that license. See Credits above.
