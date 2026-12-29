# Hrubieszów Drive — Kurier Miejski

![Hrubieszów Drive start screen](assets/og-cover.jpg)

**Play online:** <https://bianucz.github.io/hrubieszow-drive/>

A tiny open-world courier game that runs in the browser on the real streets of
Hrubieszów, Poland. Pick up a parcel, follow the route, deliver it before the
clock runs out. No build step, no runtime dependencies — plain HTML, CSS,
Canvas 2D and WebAudio.

Map data comes from OpenStreetMap (© OpenStreetMap contributors, ODbL): real
roads, buildings, land-use, railways, the Huczwa, street names, DK74/DW844
shields, named buildings and landmarks (churches, town halls, schools, hotels,
shops, …) and 26 real delivery spots (Kaufland, Poczta Polska, Urząd Miasta,
Browar Sulewski, Pałac Kiesewetterów, …).

Buildings are drawn as pseudo-3D blocks over their real footprints: heights
come from OSM `building:levels` / `height` tags and sensible per-type defaults,
then the renderer adds sun-cast shadows, lit facades, window rows, pitched
tiled roofs with ridge shading and rooftop details. The view stays 2D top-down
for driving — the extrusion always points up-screen, even in car-up mode — and
drops to flat merged silhouettes at the whole-town zoom level to stay fast.

## Run

Serve the folder over HTTP (opening `index.html` via `file://` also works in
most browsers, but HTTP is the reliable way):

```sh
cd hrubieszow-drive
python3 -m http.server 8091
# open http://localhost:8091
```

Any static host works: the whole game is `index.html`, `style.css`, `js/`,
`data/map-data.js` and `assets/fonts/`.

## Play

| Mode | What it is |
| --- | --- |
| **Courier Shift** | 90 seconds on the clock. Drive to the amber **PICK UP** marker, then to the cyan **DROP OFF** marker. Each delivery adds score and time; the shift ends when the clock hits zero. Best shift is saved locally. |
| **Police Pursuit** | 90 seconds to chase down a getaway car. Follow the red suspect marker, ram it to break its integrity and end the chase; a suspect pinned at low speed is boxed in. Best pursuit is saved locally. |
| **Free Roam** | No clock, no parcels. The HUD shows distance driven and top speed instead. |

The dotted line on the road and on the minimap is the route to your current
target. If the target is off-screen, the edge badge points towards it. In
Police Pursuit the route follows the fleeing suspect, and the suspect's
integrity bar sits under the timer in the mission card.

The main map starts in **car-up** mode: it rotates smoothly as you drive so the
car always faces the top of the screen. Press `C` (or tap the `CAR UP` button)
to switch between car-up and fixed north-up. The minimap stays north-up.

**Biscuit**, a Cavalier King Charles Spaniel (Blenheim chestnut-and-white),
rides along in the car. Press `E` (or the `DOG` button) to let him out and take
control: he uses the same `W` `A` `S` `D` / arrow keys as the car, runs on
roads, pavements, grass and gardens with no off-road penalty, and `Space` /
`S` makes him sit and cancel whatever he is doing. Press `E` again to hop back
in the car. `R` trots him back to the bumper; `H` sends him home to the Różana
5 garden. `V` first-person view becomes a low dog's-eye camera framed by
floppy spaniel ears. He can even collect and deliver parcels on a Courier
Shift, or chase the suspect in Police Pursuit.

Biscuit is **easily distracted**: every so often he spots a squirrel, cat,
pigeon, butterfly or another dog nearby and bolts after it (`SPACE` or brake to
call him off), locks onto a fascinating smell for a sniff, chases his tail in
circles, or gets a burst of zoomies. A speech bubble says what has his
attention.

The town is alive with ambient animals: wandering cats and neighbourhood dogs,
squirrels, pecking pigeons that take off when spooked, butterflies over the
gardens, and hedgehogs that curl up when approached. They react to the car and
to Biscuit, and new ones relocate near you as you travel. The Różana 5 garden
has its own residents — two cats, a corgi, pigeons, a squirrel, butterflies and
a hedgehog.

**Home is wherever you choose it.** The default is ul. Różana 5 (south-east of
the town centre), but press `B` while driving (or **SET HOME HERE** in the pause
menu) to set home at your current spot — car or Biscuit, road or grass. The
chosen spot and heading are saved in `localStorage`, appear as the amber house
pin on the map/minimap, and `H` respawns you there. The Różana 5 house itself is
still modelled from satellite imagery — a terracotta-roofed south wing with two
roof windows, a taller two-storey north wing, a dark-roofed west porch, a white
flat-roofed garage, a red-roofed garden pavilion and a dark shed, plus the paved
yard, service lane, fence, south hedge and garden trees — and its map label is
now simply `Różana 5` so it is not confused with a custom home.

**On foot & fighting.** Start it with the **WALK & SHOOT** button on the main
menu, pick **On foot · walk & shoot** under MODE in the pause dialog, or press
`F` (or the `SHOOT` HUD button) from the car / dog. WASD moves the character
(screen-relative in top-down, forward/back + turn in FPV), the mouse aims in
top-down (auto-aim on touch), left click or `Space` fires, and `F` gets back
in the car. (In the car `Space` is the handbrake — clicking the map or pressing
Space while stopped in the car shows a reminder that shooting is on foot.) Pick a weapon with `1`–`4`, the mouse wheel
or the on-screen weapon bar: **Pistol** (1), **Rifle** (2), **Machine gun** (3)
and **RPG** (4). Bullets and rockets hit pedestrians, animals, ambient cars, the
police suspect and **buildings** — wall hits leave persistent bullet holes,
RPGs leave blackened craters with cracks, and gunfire makes everyone nearby
panic and run. Knocked-down people get up and wander off after a few seconds;
hit animals scatter and return. FPV on foot has a first-person weapon view with
muzzle flash and crosshair.

**Snow.** `Y` now cycles **Clear → Rain → Snow** (and it also cycles
automatically): snow adds drifting flakes in both views, a pale winter grade on
the map/sky/ground, thicker white horizon haze and brighter lamp glow. Around
62 pedestrians and 67 animals now roam the streets, yards and parks (relocating
near you as you travel).

Press `V` (or tap the `TOP VIEW` button) to switch to **first-person view** —
a driver's-eye perspective camera at bonnet height, rendered on the same real
footprints: perspective-projected streets, lit facades with windows and doors,
pitched roofs and gable ends, building shadows, target beacons and the suspect
car. The hood is courier orange during a shift and police white/blue in a
pursuit. First-person view remembers your choice across reloads; the menu
always shows the top-down town, and zoom keys apply to the top-down map only.

| Key | Action |
| --- | --- |
| `W` / `↑` | Accelerate |
| `S` / `↓` | Brake / reverse |
| `A` `D` / `←` `→` | Steer |
| `Space` | Handbrake (drift) |
| `R` | Put the car back on the nearest road |
| `H` | Respawn at your home (default Różana 5) |
| `B` | Set home at the current spot (car or Biscuit) |
| `E` | Toggle Biscuit the dog / back in the car |
| `T` | Cycle music track (also selectable in menu/pause) |
| `Y` | Cycle weather: clear → rain → snow |
| `F` | Go on foot & shoot / back in the car (also `WALK & SHOOT` menu button / pause MODE selector) |
| `1`–`4` | Select weapon: pistol / rifle / machine gun / RPG (wheel/weapon bar too) |
| Click / `Space` | Fire while on foot |
| `C` | Map orientation: car-up / north-up |
| `V` | Toggle first-person view (FPV) / top-down map |
| `-` / `+` | Zoom the map out (down to the whole town) / in |
| `0` | Reset zoom |
| `P` / `Esc` | Pause / resume |
| `M` | Mute / unmute |
| `Enter` | Start shift / resume / restart |

Touch devices get on-screen steering, brake, drift and gas buttons. Off-road
driving (grass, courtyards, parks) is only slightly slower than tarmac — mostly
extra drag, with no hard low speed cap — so you can cut across town freely like
in a Horizon game; buildings are solid and the edge of the playable area turns
you back. Sound is procedural WebAudio — engine,
tyre noise, chimes, countdown beeps, an original looping cozy town theme
(MapleStory-inspired but composed for this game), plus six more original
tracks: `Dusk Ride` (mellow evening loop), `Pixel Dash` (upbeat chiptune),
`Nocturne` (Chopin-inspired solo piano in F major), `Waltz in A minor`
(Chopin-inspired 3/4 waltz), `Prelude` (impressionist rippling piano) and
`Mazurka` (Polish folk-dance piano in 3/4). The selector shows the title, style,
composer/performer and a short note for every track — all are original
instrumental works by this project (Hrubieszów Drive Studio), no singers. Pick
them in the menu or pause dialog, or cycle with `T`. There are no audio files,
and no copyrighted game soundtracks are downloaded or embedded — the in-game
music is synthesised from scratch. Chopin's own compositions are public domain
(he died in 1849), as are traditional Polish folk songs such as *Hej Sokoły*,
*Szła dzieweczka*, *Wlazł kotek na płotek* and the traditional melody of
*Mazurek Dąbrowskiego*; modern Polish pop/rock songs remain copyrighted and are
not included. Ambient environment sounds: neighbourhood dogs barking, passing
cars, rare car horns and pedestrians chattering.

**Atmosphere.** A slow day–night cycle (dusk → deep blue night with stars and a
moon → bright morning) washes over the world and the first-person sky, with
drifting cloud shadows, street lamps that light up at dusk/night (warm pools in
the top-down view, actual poles and glowing heads in first-person), and
leaf/dust motes on clear evenings. Weather cycles automatically through
clear → rain → snow (or press `Y`): rain brings slanted streaks, world-anchored
puddle ripples, a cool wet grade, thicker horizon fog and distant lightning
flashes; snow brings drifting white flakes, a pale winter tint and snowy haze.
Both effects also apply on the menu map and in Biscuit's dog's-eye view.

**Handling.** Steering is deliberately gentle: the maximum lock falls off with
speed, input is damped, the car gains cornering drag and eases off the throttle
as you turn, and lateral grip is a little higher — so turns are calm and the car
naturally slows into bends instead of snapping around. Biscuit's turn rate was
softened to match.

**Language.** Full **English / Polski** support. Switch in the menu sidebar or
in the pause dialog (the choice is saved); menu, HUD, mission text, toasts,
pause/game-over dialogs, Biscuit's distractions and settings all translate.

**Reading the map while driving.** Road names and building/landmark labels are
dim by default. The street you are on and any building you are passing light up
in bright amber pills (with a soft pulse), and the speed card adds a small line —
`NOW ON · ul. Piłsudskiego` or `PASSING · Poczta Polska` — with a soft chime and
a brief highlight on the street name whenever you enter a new road. Zoom the map
in/out as usual; highlighted labels stay readable even at low zoom.

**City life.** Around 30 pedestrians walk the pavements, courtyards and roads
(some pause and turn to look when Biscuit trots up; they sidestep a fast car) and
five ambient cars follow the real road graph with headlights, brake lights and
horns, yielding to the player and stopping at red lights. **Traffic lights exist
only at the two junctions where Hrubieszów really has signals** — checked against
OpenStreetMap `traffic_signals` nodes and local news: Piłsudskiego / Mickiewicza
/ Ludna and Piłsudskiego / Staszica / Leśmiana. Each junction has four approach
poles with a realistic red → red+amber → green cycle (green 7 s, amber 2 s, all-red
1 s, then the cross street for 6 s), visible top-down and in FPV.

## Music & licensing notes

All in-game music is original and synthesised live in WebAudio (no audio files,
no samples). Chopin's compositions and Polish traditional folk melodies are
public domain; the six piano/organic pieces (`Nocturne`, `Waltz in A minor`,
`Prelude`, `Mazurka`, …) are original compositions written for this game, not
transcriptions. Every entry in the music selector carries a metadata line:
title, style, composer/performer, tempo and description.

## How it is put together

| File | Role |
| --- | --- |
| [index.html](index.html) | Canvas, HUD, overlays (menu, pause, game over, boot error), touch controls |
| [style.css](style.css) | Dark "blue hour" styling, responsive and touch layouts |
| [js/world.js](js/world.js) | Decodes `map-data.js`, builds the road graph, A* routing, nearest-road lookup, building collision grid |
| [js/gfx.js](js/gfx.js) | Main canvas renderer: top-down map with pseudo-3D buildings, labels, route, markers, car, lights, skid marks — plus the perspective first-person (FPV) renderer (`renderFPV`) |
| [js/animals.js](js/animals.js) | Ambient cats, dogs, squirrels, pigeons, butterflies and hedgehogs, plus Biscuit the Cavalier King Charles Spaniel (top-down + FPV sprites) |
| [js/city.js](js/city.js) | Pedestrians, ambient traffic, and the two real signalised junctions (top-down + FPV) |
| [js/minimap.js](js/minimap.js) | Static city overview canvas plus live route, target and car arrow, animal dots and home marker |
| [js/audio.js](js/audio.js) | WebAudio synth: engine, tyres, wind, chimes, three selectable looping music tracks, ambient barks/cars/horns/chatter |
| [js/i18n.js](js/i18n.js) | English / Polish dictionary and DOM translation helpers (saved language choice) |
| [js/main.js](js/main.js) | Game loop, input, car physics, mission flow, HUD, camera, state transitions |
| [data/map-data.js](data/map-data.js) | Generated map dataset (`window.HRUB_MAP`) — the only data file the site loads; includes per-building height + type metadata |
| [tools/build_map.py](tools/build_map.py) | Reproducible OSM → `data/map-data.js` generator: roads, land-use, building footprints with height/kind styles |
| [assets/fonts/](assets/fonts/fonts.css) | Self-hosted Barlow Condensed + Manrope (woff2) |

World coordinates are metres on a local equirectangular projection around
`50.8060° N, 23.8925° E` (`x` east, `y` south). Stored coordinates in
`map-data.js` are integer decimetres; `meta.bounds` is
`[-2280, -1775, 2280, 1775]` metres. Shared OSM nodes have identical decimetre
coordinates across ways, so the routing graph keys vertices on those
coordinates.

## Rebuilding the map (optional)

`data/map-data.js` is committed, so this is only needed to refresh the city
data or change the playable bounds / POIs:

```sh
python3 tools/build_map.py
```

The script fetches from the Overpass API (needs network access and a
`User-Agent` header, which it sets), caches raw responses in `tools/.cache/`
(gitignored), and writes `data/map-data.js`. The playable bounding box and the
curated POI list live at the top of [tools/build_map.py](tools/build_map.py).

## Attribution

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright),
available under the Open Database License (ODbL). This project is not
affiliated with Google Maps.
