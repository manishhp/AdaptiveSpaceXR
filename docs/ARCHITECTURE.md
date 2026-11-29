# Luxury Dream House — Architecture Contract

This document is the contract between the modules of the mansion upgrade. Several
people (and agents) build modules **in parallel**, so every interface below is
fixed. If you own a module, implement exactly the API listed for it; if you consume
a module, only use the API listed here (it may not exist yet while you work — code
against the contract, guard with optional chaining where a module may be absent).

Stack: vanilla **three.js 0.172** + **Vite 6**, ES modules, no framework, no
TypeScript. All assets are generated at runtime (procedural geometry + canvas PBR
textures from `src/render/matlib.js`) or are GLB files in `public/models/` produced
by reproducible scripts in `tools/blender/` (headless Blender 5.2 at
`/Applications/Blender.app/Contents/MacOS/Blender`). Never download assets from the
internet. No new npm dependencies.

## 1. The property (coordinates)

Units are metres. +X east, +Z south (front/street), +Y up. Authoritative data is in
`src/world/zones.js` (rooms, openings, stairs, outdoor zones, stages). Import from
there; never copy numbers.

```
                     N (river, z = -31 .. -49, water y = -1.0)
   z=-24  ~~~~~~ river bank top ~~~~~~~~~~~ dock x14..18 z-34.5..-24 ~~~~~~~
          riverside zone (stage 14): rear lawn, terrace, dock, fishing spot
   z=0  +----------------+--------+--------+--------+  ---- garden (west, x<0) | parking (east, x>40)
        |  KITCHEN &     |  REAR  | STUDY  | BATH   |
        |  DINING        | LOBBY  | 24..32 | 32..40 |  level 1 above: GYM (x0..16 z0..12)
        |  x0..16 z0..12 | z0..5  | z0..12 | z0..12 |                 BALCONY roof terrace (x24..40, z0..24)
   z=5  |                +--------+        |        |
        |                | STAIR  |        |        |  stair hall double height (to y 7.4)
        |                | HALL   |        |        |  landing y=2.0 at z5..9; main flight x18.5..21.5 z13->9
   z=12 +-----arch-------+ z5..16 +--door--+--door--+  side flights x16.2..17.8 & x22.2..23.8 z9->13 (y2->4)
        |  GRAND LIVING  |        |  MASTER BEDROOM |  level 1 above: MUSIC (x0..16 z12..24)
        |  HALL          +--------+  x24..40 z12..24|  GALLERY bridge x16..24 z13..16 at y=4
   z=16 |  x0..16        | FOYER  |                 |
        |  z12..24       | 16..24 |                 |  foyer double height (to y 7.4)
   z=24 +==glass=========+=FRONT==+=====glass=======+
                     S  front court (stage 1): fountain (20,42), turning circle r10,
                        driveway x17..23 z52..100, spawn (20, 62). Parking lot x44..70 z30..50.
```

* Ground floor y=0, ceiling 3.6. First floor slab top y=4.0, ceiling 7.4, roof top 7.8.
* Foyer and stair hall are double height (open to 7.4). Gallery bridge at y=4 spans
  x16..24, z13..16 and connects the music room (door on x=16) and the balcony (door on x=24).
* Openings (doors, arches, windows, glass walls) are listed in `zones.js > openings`.
  **Furniture must keep a 1.2 m clear zone in front of every door/arch and must not
  sit in front of glass walls below 0.5 m from them except low items.**
* Exterior walls are 0.3 m thick (centred on the wall plane), interior 0.16 m. So a
  room x0..x1 has usable interior roughly x0+0.15 .. x1-0.15 next to exterior walls,
  x0+0.08 next to interior walls.

## 2. Module ownership

Each file has exactly one owner. Do not edit files you don't own — if you need
something from another module, consume its contract API and note the need in your
final report.

| Owner | Files |
|---|---|
| core (lead) | `src/main.js`, `src/core/*`, `src/world/zones.js`, `src/render/matlib.js`, `docs/ARCHITECTURE.md` |
| SHELL | `src/world/layout.js`, `src/world/house.js`, `src/world/shell/*`, `src/world/catalog/finishes.js`, `src/world/slots/shell.js` |
| FURN-A (entrance, living, stair, lighting, soft decor) | `src/world/catalog/living.js`, `src/world/catalog/decor.js`, `src/world/catalog/lighting.js`, `src/world/slots/entrance.js`, `src/world/slots/living.js`, `src/world/slots/staircase.js`, `src/world/slots/gallery.js` |
| FURN-B (kitchen, dining, bathroom) | `src/world/catalog/kitchen.js`, `src/world/catalog/bath.js`, `src/world/slots/kitchen.js`, `src/world/slots/bath.js` |
| FURN-C (bedroom, study, balcony, garden & dock furniture) | `src/world/catalog/bedroom.js`, `src/world/catalog/study.js`, `src/world/catalog/outdoorFurniture.js`, `src/world/slots/bedroom.js`, `src/world/slots/study.js`, `src/world/slots/balcony.js`, `src/world/slots/garden.js` |
| FURN-D (music room, gym) | `src/world/catalog/music.js`, `src/world/catalog/gym.js`, `src/world/slots/music.js`, `src/world/slots/gym.js` |
| OUTDOOR | `src/world/outdoor/*`, `src/world/catalog/landscape.js`, `src/world/slots/outdoor.js` |
| ATMOS | `src/world/lighting.js`, `src/world/dust.js`, `src/env/*`, `src/audio/*`, `src/render/postfx.js` |
| PLAYER | `src/player/*`, `tools/blender/*`, `public/models/*` |
| SYSTEMS | `src/systems/interaction.js`, `src/systems/activities/*`, `src/systems/vehicles.js`, `src/ui/activity/*` |
| UIPROG | `index.html`, `src/style.css`, `src/ui/*` (except `src/ui/activity/*`), `src/systems/furniture.js`, `src/systems/renovation.js`, `src/systems/progress.js`, `src/systems/tasks.js` |

`src/world/catalog/index.js` and `src/world/slots/index.js` are owned by core and
simply aggregate the files above.

## 3. Install pattern & shared context

Every module exposes an `install*` function. `main.js` creates a shared `ctx` and
calls them in this order; each install stores its API on `ctx` and may return an
object with `update(dt)`. Installs must not assume later modules exist at install
time — look them up on `ctx` lazily when needed.

```js
ctx = {
  THREE, renderer, scene, camera, canvas,
  state, settings, requestSave, saveNow,          // src/core/state.js
  bus, input, ground,                             // src/core/events.js, input.js, ground.js
  quality: 'high' | 'low',
  // filled by installs:
  audio, house, outdoor, env, lighting, catalog, slots, furniture, renovation, progress, tasks,
  interaction, activities, vehicles, character, player, rig, ui,
}
```

| Order | Call | Sets |
|---|---|---|
| 1 | `installAudio(ctx)` (`src/audio/audio.js`) | `ctx.audio` |
| 2 | `installEnvironment(ctx)` (`src/env/index.js`) | `ctx.env`, `ctx.lighting` |
| 3 | `installHouse(ctx)` (`src/world/house.js`) | `ctx.house` |
| 4 | `installOutdoor(ctx)` (`src/world/outdoor/index.js`) | `ctx.outdoor` |
| 5 | `installFurniture(ctx)` (`src/systems/furniture.js`) | `ctx.furniture`, `ctx.renovation`, `ctx.progress`, `ctx.tasks` |
| 6 | `installInteraction(ctx)` (`src/systems/interaction.js`) | `ctx.interaction` |
| 7 | `installActivities(ctx)` (`src/systems/activities/index.js`) | `ctx.activities` |
| 8 | `installVehicles(ctx)` (`src/systems/vehicles.js`) | `ctx.vehicles` |
| 9 | `await installPlayer(ctx)` (`src/player/index.js`) | `ctx.character`, `ctx.player`, `ctx.rig` |
| 10 | `installUI(ctx)` (`src/ui/index.js`) | `ctx.ui` |

Frame loop (main.js): `dt` clamped to 0.05 s; every returned `update(dt)` runs in
install order, then `ctx.env.render(dt)` if provided (ATMOS owns post-processing),
else a plain `renderer.render`. Every `update(dt)` must be cheap.

Other hooks main.js provides / calls:

* `ctx.startGame()` (UI calls it from the start button: starts audio, emits
  `game:start`, resumes), `ctx.pauseGame()`, `ctx.resumeGame()`, `ctx.setQuality(q)`.
* `setQuality(q)` is forwarded to `ctx.env, lighting, house, outdoor, furniture,
  player, vehicles` if they implement `setQuality`.
* `ctx.env.resize()` is called on window resize (ATMOS sets renderer/composer size).
* Escape routing: if a panel is open (`input.modal > 0`) main emits `ui:escape` (UI
  closes the top panel); else if `ctx.activities.current` → `ctx.activities.stop()`;
  else toggles pause (`game:pause` / `game:resume`; UI shows/hides the pause menu).
  Losing pointer lock while freely playing also pauses.
* Main emits `loading` (text) during installs and `loaded` `{ failures }` at the end; UI
  enables its start button on `loaded`.
* `N` toggles mute (main). `window.__game = ctx` in dev builds for testing.
* `input.playing` is false until the game starts and while paused; `input.active`
  is playing && no modal panel. Gameplay key handlers must check `input.active`.

## 4. Events (`bus`)

| Event | Payload | Emitted by |
|---|---|---|
| `input:key` | `{ code, repeat, event }` | input (every keydown; check `input.active`) |
| `input:keyup` | `{ code }` | input |
| `input:look` | `{ dx, dy }` | input (mouse look, only when active) |
| `input:wheel` | `{ dy }` | input |
| `input:click` | `{ x, y, button, locked, modal }` | input (canvas mousedown) |
| `input:modal` | count | input |
| `game:start` / `game:pause` / `game:resume` | – | main |
| `game:saved` / `game:loaded` / `game:reset` | state | state.js |
| `toast` | `string` or `{ text, icon?, ms? }` | anyone; UI shows it |
| `prompt` | `{ title?, actions: [{ key, label, disabled?, hint? }] }` or `null` | interaction; UI shows it |
| `hud:hint` | `string` or `null` (persistent contextual hint line, e.g. activity controls) | activities/vehicles |
| `room:enter` | `{ room, zone }` (room/zone objects from zones.js or null) | player |
| `slot:built` | `{ slot, object, option, damaged }` | furniture (after (re)building a slot object) |
| `slot:renovated` | `{ slot, option, prev }` | renovation |
| `stage:unlocked` | `{ stage }` | progress |
| `lock:changed` | `{ id, locked }` (opening id or zone id) | progress |
| `renovate:open` | `{ slotId }` | anyone → UI opens the renovation panel |
| `activity:start` / `activity:end` | `{ id, interactable }` | activities |
| `vehicle:enter` / `vehicle:exit` | `{ id, kind }` | vehicles |
| `camera:mode` | `'first'|'third'|'free'` | rig |
| `env:time` | `{ hour, phase }` (phase: dawn/morning/noon/afternoon/sunset/evening/night) | env, ~1/s |
| `env:weather` | `{ kind }` | env |
| `character:changed` | state.character | player (after applying appearance) |
| `sfx` | `{ name, position?, volume? }` | anyone → audio plays a one-shot |
| `photo:taken` | `{ dataURL }` | activities |

## 5. State & saving (`src/core/state.js`)

`state` (persisted, see file for the full default shape):
`state.progress.selections[slotId] = optionIndex` (0/1/2; absent = damaged),
`state.progress.secondary[slotId] = variantId`, `state.progress.stage`,
`state.progress.tasksDone`, `state.progress.rewards`, `state.progress.activities`,
`state.progress.theme`, `state.character.*`, `state.player.{x,y,z,yaw,cam,vehicle}`,
`state.env.{time, autoTime, timeScale, weather}`.
`settings` (persisted separately): `master, ambience, effects, music, muted,
sensitivity, quality, qualityChosen, view, showGuide`.
Call `requestSave()` after mutating (debounced). `saveNow()`, `loadGame()`,
`resetGame()` exist; `game:loaded` / `game:reset` tell systems to re-apply state
(furniture rebuilds every slot, player teleports, env re-reads time/weather,
character re-applies appearance).

## 6. Ground & collision (`src/core/ground.js`)

* Walkable surfaces: `ground.addSurface({kind:'rect',x0,x1,z0,z1,y})` and ramps
  `{kind:'ramp',x0,x1,z0,z1,axis:'z',from,to,y0,y1}`. `ground.setTerrain((x,z)=>y)`
  for the outdoor terrain (OUTDOOR owns it). `ground.heightAt(x,z,currentY)`
  returns the highest surface not more than 0.45 m above `currentY`.
* SHELL adds a rect surface for every room floor (y = level height), ramps for the
  three stair flights, a rect for the landing and the gallery, rects for the
  balcony deck, porch/steps.
* Colliders are boxes `{x0,x1,z0,z1,y0,y1}`. Static: `ground.addStatic(...)`.
  Switchable groups: `ground.setGroup(id, boxes, enabled)`, `enableGroup(id, bool)`.
  The player collides with boxes overlapping its body span `[y+0.4, y+1.75]`, so
  stair treads/floors are never colliders; walls, railings and furniture are.
* Group ids in use: `door:<openingId>` (SHELL, a closed/locked door), `lock:<openingId>`
  (SHELL, construction barrier for locked arches), `zone:<zoneId>` (OUTDOOR, fences of
  locked zones), `stairs:lock` (SHELL, barrier at the stair foot until stage 7),
  `slot:<slotId>` (furniture), `vehicle:<id>` (vehicles).

## 7. Material library (`src/render/matlib.js`)

Use `MAT.*` for every prominent surface (see the header of the file for the full
list): `wood(species,{finish})`, `woodFloor(species,{pattern})`, `marble(kind)`,
`stone(kind)`, `tile(kind)`, `fabric(color,{weave})`, `leather(color)`,
`metal(kind)`, `glass({tint,frosted,opacity})`, `paint(color,{gloss})`,
`plaster(color)`, `venetian(color)`, `concrete(color)`, `terrazzo(base)`,
`ceramic`, `porcelain`, `carpet`, `rubber`, `plastic`, `emissive(color,i)` (new
material each call), `screen()` (new each call), `leaf`, `bark`, `water`,
`grime()`, `dirty(material, amount)`. Textures are in metres: use `metreUV(geo)`
(matlib) or `boxUV`/`worldUV` (`src/world/materials.js`). Materials are cached and
shared — **never mutate a material you got from MAT** except emissive()/screen(); clone it.
Low-poly is not the goal: use `RoundedBoxGeometry`, `LatheGeometry`,
`ExtrudeGeometry` with bevels, `TubeGeometry`, enough segments for curves, real
proportions, bevelled edges, stitching/piping details, cushions, legs, handles.

## 8. Renovation slots & catalog

### Catalog (`src/world/catalog/*.js`, aggregated by `catalog/index.js`)

Each catalog file `export default { [category]: CategoryDef, ... }`:

```js
CategoryDef = {
  label: 'Sofa',                         // shown in UI ("Choose your sofa")
  damaged: (ctx, slot) => THREE.Group,   // old/broken/dusty version
  options: [ OptionDef, OptionDef, OptionDef ],  // exactly 3, index 0..2
}
OptionDef = {
  id: 'sofa-classic', name: 'Classic Chesterfield',
  style: 'Classic' | 'Modern' | 'Contemporary' | 'Minimalist' | 'Luxury' ...,
  theme: 'classic' | 'modern' | 'minimal' | 'warm' | 'contemporary',
  material: 'Tufted velvet, walnut feet', color: 'Emerald', colorHex: '#2f5d4f',
  description: 'One sentence.',
  variants: [ { id, name, swatch: '#hex' }, ... ],   // optional secondary customisation (2-4)
  build: (ctx, slot, variantId) => THREE.Group,
}
```

Option index convention: **0 = classic / traditional, 1 = modern, 2 = premium /
contemporary**, and the three must be genuinely different designs (shape,
silhouette, materials), not recolours.

Builders return a `THREE.Group` whose origin is on the floor at the item's centre,
front facing **+Z**, sized to `slot.size` when given (`{w, d, h?}` metres; fit to it,
never exceed it by more than 5%). Builders read only `slot.size`/`slot.params`.
Optional `group.userData`:

* `footprint: [w, d]` → collision box (omit for rugs, wall art, ceiling lights).
* `fixtures: [{ position: Vector3 (local), color, intensity, distance, mats: [material], kind: 'point'|'spot' }]`
  → registered with the lighting light pool (do **not** add `THREE.PointLight`s yourself).
* `anchors: { seat: {x,y,z,yaw}, sleep: {...}, use: {...}, ... }` local positions/yaw (rad)
  where the character goes for an activity (yaw 0 = character faces +Z).
* `parts: { door: Object3D, drawer: Object3D, screen: Mesh, water: Object3D, ... }` named
  parts that activities animate (e.g. fridge door pivot, TV screen mesh, shower water).
* `animate: (dt, time) => void` for idle animation (fountain water, ceiling fan, clock).
* `interactParts`: not needed — interaction is declared on the slot.

### Shared categories (any slot file may use them)

Owned by FURN-A and usable in every room: `ceilingLight` (flush/semi-flush room
light, size ~1 x 1), `chandelier` (statement fixture, size given by slot, hangs from
`slot.params.ceilingY`), `pendant` (single/trio pendants over islands/tables,
`params.ceilingY`, `size.w` = run length), `floorLamp`, `tableLamp`, `wallSconce`,
`plant` (≤ 1.2 m), `largePlant` (1.6–2.4 m), `painting` (wall art, size w x h, group
origin at the wall surface centre-bottom of the frame, `y` = bottom of frame),
`sculpture`, `vase`, `rug` (size w x d), `curtains` (size w x h, origin at the wall,
hangs downward from `params.top`). Ceiling-hung items use `slot.y` = floor y and
`params.ceilingY` = ceiling height (absolute y).
Owned by SHELL: `floor`, `wall`, `ceiling` (finishes), `door`, `windowFrame`.

### Slots (`src/world/slots/*.js`, aggregated by `slots/index.js`)

Each slot file `export default [ SlotDef, ... ]`:

```js
SlotDef = {
  id: 'living.sofaA',            // '<room>.<name>' unique
  room: 'living',                // room id from zones.js, or 'staircase', or outdoor zone id
  stage: 2,                      // stage that must be unlocked to renovate (defaults from room)
  category: 'sofa',              // catalog key
  label: 'Main sofa',
  x, y, z,                       // world position of the origin (y = floor height, 4.0 upstairs)
  rot: 180,                      // degrees about Y (0 = front faces +Z)
  size: { w: 3.2, d: 1.0, h: 0.9 },
  params: {},                    // free-form for the builder (e.g. { seats: 3 })
  key: true,                     // counts toward unlocking the next stage (≥ 1 per room)
  interact: [ ActivitySpec... ], // see §9; activities available once the slot is renovated
  damagedInteract: false,        // true if activities also work in damaged state (rare)
}
```

* Shell finishes are slots too: categories `floor`, `wall`, `ceiling` (one each per
  room) with `kind: 'finish'` and no position; SHELL applies them with
  `house.setFinish(roomId, part, optionIndex | null, variantId)`. Finish OptionDefs
  provide `material: (ctx, roomId) => THREE.Material` instead of build (FINISH
  OptionDefs keep id/name/style/... fields). The renovation UI previews them on a sample panel.
* Every room needs: floor, wall, ceiling finish slots + **8–16 object slots**. Doors
  (category `door`) and windows (category `windowFrame`) are slots owned by SHELL.
* Furniture does not overlap other slots, walls or door clear zones. Positions are
  architecturally sensible and every option is built to fit the slot size.

### Furniture manager (UIPROG, `src/systems/furniture.js`)

* Builds every slot: `state.progress.selections[slot.id]` → `option.build(...)`, else
  `category.damaged(...)`; positions it; registers `slot:<id>` collider from
  `userData.footprint` (rotated); registers fixtures with `ctx.lighting.addFixture`;
  emits `slot:built`.
* `ctx.furniture.get(slotId) → { slot, object, optionIndex, damaged }`,
  `ctx.furniture.rebuild(slotId)`, `ctx.furniture.slotsInRoom(room)`,
  `ctx.furniture.pick(raycaster) → slotId|null` (meshes carry `userData.slotId`).
* `ctx.renovation.open(slotId)`, `ctx.renovation.apply(slotId, optionIndex, variantId)`
  (plays the renovation animation, saves, emits `slot:renovated`).
* `ctx.progress.stage`, `isUnlocked(areaOrRoomId)`, `roomProgress(roomId) → 0..1`,
  `houseProgress() → 0..1`, `canRenovate(slot)`; unlocks stage n+1 when every `key`
  slot of stage n is renovated (keep it quick: ~4–6 key slots per stage).
* `ctx.tasks` task list + rewards (outfits, cars, decor).

## 9. Interaction & activities (SYSTEMS)

`ctx.interaction.register(Interactable) → handle` (`handle.remove()`), where

```js
Interactable = {
  id, label,                         // 'Television'
  position: THREE.Vector3 | () => Vector3, // world
  radius: 1.6,                       // interaction distance (metres, horizontal)
  level?: 0|1,                       // optional; compares with player level
  priority?: number,
  actions: [ { key: 'E', label: 'Watch TV', run: () => void, enabled?: () => bool, hint?: string } ],
  object?: Object3D,                 // for look-at targeting and highlight
}
```

The manager picks the best interactable (distance + camera look direction), emits
`prompt` with its actions (keys E, F, R, G, Q, X allowed; `R` is reserved for
"Renovate" which SYSTEMS adds automatically for slots whose renovation is
available), and runs the action on keypress. Doors: SHELL registers door
interactables via `ctx.interaction` lazily (on first update, if present).

`ActivitySpec` (in `slot.interact`): `{ id: 'watchTv', key: 'E', label: 'Watch TV',
anchor: 'seat', pose: 'sit', ui?: 'tv', duration?: seconds, sound?: 'tvOn',
repeatable: true, cancelable: true }`. Activities are implemented by SYSTEMS by `id`.
Required activity ids (spec table): `sit`, `relax`, `watchTv`, `playMusic`, `lights`,
`openFridge`, `cook`, `makeCoffee`, `makeTea`, `washDishes`, `eat`, `openCabinet`,
`sleep`, `changeClothes`, `dressingTable`, `readBook`, `study`, `useComputer`,
`lampToggle`, `organizeBooks`, `shower`, `bath`, `sink`, `mirror`, `piano`,
`guitar`, `drums`, `keyboard`, `microphone`, `speakers`, `treadmill`, `bike`,
`dumbbells`, `benchPress`, `yoga`, `stretch`, `drinkWater`, `drinkCoffee`,
`watchView`, `photo`, `garden`, `swing`, `fountain`, `fish`, `enterCar`,
`enterBoat`, `inviteGuests`.

## 10. Player, camera, character (PLAYER)

* `ctx.player`: `position` (Vector3 with y), `heading`, `speed`, `level` (0/1),
  `room`, `zone`, `teleport(x,y,z,yaw)`, `lockTo({position, yaw, pose})` (stand/sit
  the character at an anchor in world space; disables walking), `release()`,
  `frozen` (bool), `inVehicle` (set by vehicles), `jump()` (Space).
* `ctx.rig`: `mode` ('first'|'third'|'free'), `setMode(m)`, `cycleMode()` (V),
  `focusOn(target: Vector3, { distance, yaw?, pitch?, duration? })` (smooth camera
  move for renovation / activities, overrides normal follow), `release()`,
  `shot(name)` cinematic presets: `'exterior'` (slow orbit around the house),
  `'top'` (top-down), `'overview'` (architectural 3/4), `'room'` (overview of current
  room), `'river'`, `'garden'`; `follow(object, offset)` for vehicles, `shake(amount)`.
  Free camera: WASD fly, mouse look, Space/C up/down, Shift fast, wheel speed.
* `ctx.character`: `object`, `setPose(name|null)` with poses `idle, sit, sitLow,
  sleep, lieBath, stand, cook, type, read, run, cycle, lift, bench, yoga, stretch,
  piano, guitar, drums, mic, drive, fish, swing, water, shower, drink, photo, wave,
  dance`, `applyAppearance(state.character)`, `update(dt, speed)`.
  Poses blend smoothly (0.3–0.5 s).

## 11. Lighting, environment, audio (ATMOS)

* `ctx.lighting.addFixture({ room, position: Vector3 (world), color, intensity,
  distance, mats, kind }) → handle` (`handle.setOn(bool)`, `handle.setColor`,
  `handle.setIntensity`, `handle.remove()`). A **pool of at most 10 real
  PointLights** (+2 shadowed spots/points on High) is assigned each frame to the
  most relevant fixtures (on, near the camera, same level), so the shader light count
  never changes. Emissive `mats` always show the fixture's on/off state.
* `ctx.lighting.toggleRoom(roomId) → on`, `setRoomScene(roomId, 'bright'|'warm'|'cinema'|'night'|'off')`.
* `ctx.env`: `hour`, `phase`, `setTime(h)`, `setWeather(kind)` (`sunny`, `cloudy`,
  `rain`, `heavyRain`, `fog`, `storm`), `weather`, `rain` (0..1), `isNight`,
  `sunDir`. Interior fixtures switch on automatically at dusk.
* `ctx.audio`: `ctx` (AudioContext), `listener`, `buses.{master,ambience,effects,music}`
  (GainNodes; SYSTEMS connects instrument synths to `buses.music`),
  `sfx(name, {position?, volume?, rate?})`, `loop(name, {position?, volume?}) →
  {stop(), setVolume(v), setRate(r), setPosition(v)}`, `footstep(surface, speed)`,
  `setVolumes(settings)`, `setMuted(bool)`, `start()` (after first user gesture).
  Sound names (all synthesized): `click, uiOpen, uiClose, select, whoosh, sparkle,
  hammer, saw, drill, dust, success, unlock, door, doorClose, slide, lightOn,
  lightOff, tvOn, tvOff, fridgeOpen, fridgeClose, drawer, chop, sizzle, boil, pour,
  coffee, microwave, ding, dishes, water, splash, shower, bath, toilet, pageTurn,
  type, mouseClick, bookThump, treadmill, bike, weights, yogaBell, gulp, swing,
  fountain, reel, fishBite, carDoor, engineStart, engine, boatEngine, horn,
  camera, thunder, rain, birds, wind, river, crowd, piano:<midi>, guitar:<midi>,
  drum:<kick|snare|hat|tom|crash>`.

## 12. UI (UIPROG) and design tokens

UIPROG owns `index.html`, `src/style.css` and `src/ui/*`, and exposes
`ctx.ui.toast(text)`, `ctx.ui.openPanel(el) / closePanel(el)` (modal handling via
`input.pushModal/popModal`), `ctx.ui.confirm(text) → Promise<bool>`.
Other modules that build their own DOM (activity panels in `src/ui/activity/`,
character customisation lives in UIPROG) use these CSS custom properties defined in
`:root` of style.css:

```
--ui-bg: rgba(14, 16, 18, 0.72);   --ui-bg-solid: #121416;  --ui-blur: 18px;
--ui-border: rgba(255, 255, 255, 0.09);  --ui-text: #f3efe8;  --ui-muted: #a59f95;
--ui-accent: #d6b27c;  --ui-accent-2: #8fb3a6;  --ui-danger: #e07a6a;
--ui-radius: 18px;  --ui-shadow: 0 30px 80px rgba(0,0,0,.45);
--font-ui: "SF Pro Text", "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif;
--font-display: "Iowan Old Style", "Palatino Linotype", "Book Antiqua", Georgia, serif;
```

Panels: dark translucent glass (`backdrop-filter: blur(var(--ui-blur))`), thin
borders, generous spacing, champagne accent, smooth 200–350 ms transitions, keyboard
accessible (Esc closes), no emoji icons — use inline SVG icons.

## 13. Controls

| Key | Action |
|---|---|
| WASD / arrows | move (arrows ←/→ turn) |
| Mouse | look (click to capture) |
| Shift | run / fast fly |
| Space | jump (free cam: up) ; C: free cam down |
| E | primary interaction (F, G, Q, X secondary when shown) |
| R | renovate the object you are looking at (also: click it) |
| Tab | house / renovation menu (progress, rooms, tasks, themes) |
| M | house map (floors, fast travel) |
| V | cycle camera: first → third → free |
| 1–6 | cinematic shots while in free camera |
| L | lights in the current room (hold-free: cycles scenes with Shift+L) |
| T | time & weather panel |
| P | photo mode |
| K | wardrobe / character (only in bedroom by the wardrobe via E; K opens anywhere) |
| N | mute / unmute |
| Esc | close panel / exit activity / pause menu |

## 14. Outdoor plan (shared by OUTDOOR and FURN-C)

OUTDOOR builds terrain, paths, lawns, vegetation, water, the fountain, pond, flower
beds, herb garden, hedges, fences/gates of locked zones, driveway, carport, dock,
lamp posts, cars and the boat. FURN-C places garden/terrace/balcony/dock furniture
slots. Reserved spots (world x, z; ground y from `ground.heightAt`):

| Spot | Owner | Where |
|---|---|---|
| Living terrace (stone, y=0) | OUTDOOR paving, FURN-C lounge set slot | x 0..14, z 24..30 |
| Pergola + outdoor dining | FURN-C (`garden.pergola`, `garden.dining`) | centre (-12, 31), 7 x 5 m |
| Swing under a large tree | OUTDOOR tree at (-24, 50); FURN-C `garden.swing` at (-22, 47.5) | |
| Koi pond with stepping stones | OUTDOOR `garden.pond` | centre (-32, 30), r 6 |
| Parterre flower beds | OUTDOOR `garden.bedA/B/C` | x -20..-4, z 42..70 |
| Benches | FURN-C `garden.benchA` (-10, 58) rot 90, `garden.benchB` (-36, 64) | |
| Herb / vegetable garden (gardening activity) | OUTDOOR `garden.herbs` | centre (-44, 42), 8 x 6 m |
| Front fountain (turning circle) | OUTDOOR `frontyard.fountain` | (20, 42) r 3.2 |
| Carport (3 bays) | OUTDOOR `parking.carport` | x 44..70, z 30..37 |
| Car bays (parked cars) | OUTDOOR vehicles | (49, 33.5), (57, 33.5), (65, 33.5), yaw facing +z |
| Rear river terrace (stone, y=0) | OUTDOOR paving; FURN-C `riverside.lounge` | x 4..36, z -8..0 |
| Fire-pit seating | FURN-C `riverside.firepit` | (32, -15) |
| Dock + mooring | OUTDOOR `riverside.dock` (deck), boat at mooring | see zones.outdoor.dock |
| Dock seating / fishing chair | FURN-C `riverside.dockSeat` | (16, -32.5) facing -z |
| Gate west side → riverside | OUTDOOR fence gate | (-6, 0) |

Vehicles: OUTDOOR exposes `ctx.outdoor.vehicles = [{ id, kind: 'car'|'boat', name,
object (Group, world-placed), parts: { wheels: [Object3D], steering?, doors: [pivot],
propeller? }, seat: {x,y,z} (local driver eye/seat), exitOffset: {x,z} (local),
unlock: { stage } | { reward } }]` — three cars (`car-gt` stage 13, `car-suv`
reward, `car-roadster` reward) and one boat (`boat`, stage 14). Drivable car area:
front court + driveway + car court (+ garden lawns once unlocked); boat: the river
water (river extends far east/west for exploration, |x| ≤ 400). `ctx.outdoor.water`
= `{ zCenter, halfWidth, y, x0, x1 }`.

## 15. Rules for every module

* Performance budget on an M-series laptop at 1440p, High: ≥ 50 fps. Merge static
  geometry where easy (`BufferGeometryUtils.mergeGeometries` per material), use
  `InstancedMesh` for repeated vegetation/books/etc, keep shadow casters sensible,
  no per-frame allocations in hot paths.
* Low quality must remain usable on integrated GPUs.
* No `alert/confirm/prompt` dialogs. No console errors. No network requests.
* Verify with `npx vite build` (must succeed). Do not start long-running dev servers
  or leave background processes running. Do not `git commit`.
