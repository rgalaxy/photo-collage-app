# Juragan Kebun art

Original artwork drawn for this game. Every file can be replaced on its own.

## Change a picture

**Same name, SVG:** overwrite the file. Done.

**New name or format (PNG, WebP):** drop the file in, then change its `src` in
`src/app/pages/juragan-kebun-game/kebun-assets.ts`. Any resolution works; about
2-3x the size below looks sharp on phones.

A missing or broken picture on the hill shows as a pink box with its name, and
the game still runs.

## Colours of the hill

Coast is orange, Slope is teal, Highland is purple. The seed labels and the name
banners take these from `TERRACE_COLORS` in `kebun-assets.ts`. If you redraw the
ground blocks in other colours, change them there too so they still match.

## Sizes

One ground tile is 128 units wide and 64 deep. "Anchor" is the point of the
picture that sits on the centre of its tile.

| Folder | What | Size | Anchor |
| --- | --- | --- | --- |
| `crops/` | `<crop>-young`, `<crop>-ripe`, plus the shared `sprout` and `sapling` | 128 x 176 | 64, 140 |
| `terrain/` | `coast`, `slope`, `highland` ground blocks | 128 wide, top face 64 deep | 64, 32 |
| `terrain/` | `soil`, `soil-rich`, `paddy`, `locked` | 128 x 88 | 64, 44 |
| `props/` | barn (4 sizes), market stall, volcano and its lava rock, monkey, the hired helpers and so on | see `kebun-assets.ts` | |
| `items/` | crop icons in the menus | 96 x 96 | |
| `buyers/` | buyer portraits | 96 x 96 | |
| `upgrades/` | tool icons, also placed on the hill once bought | 96 x 96 | |

Rotten crops are made from the ripe picture by code. To draw your own, add
`crops/<crop>-rotten.svg` and list the crop in `OWN_ROTTEN_ART`.

Crops: `bawang` shallot, `padi` rice, `cabai` chili, `teh` tea, `kelapa`
coconut, `kopi` coffee, `apel` apple, `durian`.
