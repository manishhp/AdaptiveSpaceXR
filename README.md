# AdaptiveSpace XR: House Tour

An interactive 3D tour of a furnished single-storey home that runs in the browser. You walk a character up the garden path, open the front door and explore six connected rooms (entrance hall, living room, kitchen & dining, bedroom, bathroom and study). You can play in third person or first person. The aim is to show the layout and feel of the home through real-time lighting, materials, sound and free movement.

## Prerequisites

- Node.js 18 or newer (tested with Node 26) and npm
- A desktop browser with WebGL 2: current Chrome, Edge, Firefox or Safari
- Optional: Blender (tested with 5.2 LTS), only if you want to rebuild the character model

## Setup and run

```bash
npm install
npm run dev
```

These commands are the same in PowerShell or Command Prompt on Windows, and in Terminal on macOS or Linux. Open the URL Vite prints (usually `http://localhost:5173`), then click Start exploring.

Production build:

```bash
npm run build     # outputs to dist/
npm run preview   # serves dist/ locally
```

## Windows laptops

The app runs the same way on Windows 10/11 in Chrome, Edge or Firefox. Use PowerShell or Command Prompt in the project folder:

```powershell
npm install
npm run dev
```

Things worth knowing on a Windows laptop:

- **`npm` is blocked in PowerShell** ("running scripts is disabled on this system"): run the commands from Command Prompt instead, or call `npm.cmd install` / `npm.cmd run dev`. You can also allow local scripts once with `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`.
- **Laptops with two GPUs (Intel + NVIDIA/AMD)**: for best performance, open Windows Settings → System → Display → Graphics, add your browser, and set it to High performance.
- **Touchpad stops working while you hold W**: Windows pauses the touchpad while keys are held, to ignore your palm. Use the arrow keys to turn instead, plug in a mouse, or set Settings → Bluetooth & devices → Touchpad → Touchpad sensitivity to "Most sensitive".
- **Holding Shift to run**: tapping Shift five times quickly opens the Windows Sticky Keys prompt. Hold Shift rather than tapping it, or turn off the shortcut in Settings → Accessibility → Keyboard.
- **Rebuilding the character** (optional): `npm run character` finds Blender in `C:\Program Files\Blender Foundation\Blender <version>\`. For a Microsoft Store or portable install, set the path first: `$env:BLENDER="D:\Apps\Blender\blender.exe"; npm run character`.
- **Line endings**: `.gitattributes` keeps text files LF and marks the `.glb` model as binary, so a Windows checkout cannot corrupt it.

## Controls

| Input | Action |
| --- | --- |
| W A S D | Walk and strafe (relative to the camera) |
| Up / Down arrows | Walk forward / back |
| Left / Right arrows | Turn the camera (handy on laptop touchpads, see Windows notes) |
| Shift (hold) | Run |
| Mouse | Look around. Click the view to capture the mouse, or drag with the left button |
| Scroll wheel | Zoom the third-person camera in or out |
| V | Switch between third-person and first-person view |
| E | Open or close the nearest door |
| L | Switch the lights in the room you are in |
| M | Mute or unmute |
| Esc | Pause and open the menu |

The menu (shown on start and on Esc) has sliders for master, ambience and effects volume, a mute checkbox, mouse sensitivity, camera view (third or first person) and graphics quality (High or Low). Settings are saved in the browser's localStorage. The HUD also has buttons to switch the view and to mute.

## What you will find

- House: 16 × 12 m, with exterior and interior walls, real door and window openings, an archway into the living room and kitchen, hinged doors, framed and glazed windows (a frosted one in the bathroom), skirting boards, crown moulding, a gabled tiled roof, a brick plinth and a covered porch.
- Furniture: built procedurally for every room. Sofa, armchairs, TV unit, bookshelves with books, dining set, kitchen with island, hob, sink, hood and fridge, bed with nightstands, wardrobe, bathtub, vanity, toilet, desk setup, rugs, curtains, plants, wall art and a working wall clock.
- Rendering: PBR materials with procedural textures (wood planks, marble tile, ceramic tile, carpet, fabric, siding, roof tiles, grass, pavers). There is a late-afternoon sun with soft shadows through the windows, sky fill light, switchable ceiling and lamp lights, and an environment map for reflections. Post-processing adds GTAO ambient occlusion, bloom on lamps, ACES tone mapping and SMAA anti-aliasing. A physical sky and dust motes add atmosphere.
- Navigation: circle-vs-box collision against walls, closed doors, open door leaves, furniture, trees and the garden fence. Doorways and archways are passable. In third person the camera pulls in when a wall or ceiling would block the view. In first person you look from eye height with a gentle head-bob.
- Audio: everything is synthesised with Web Audio, so no files are needed. Wind and birdsong play outside and are muffled when you go indoors. Inside there is a soft room tone, a ticking clock in the living room and a humming fridge in the kitchen, both positional. Footsteps change with the floor surface (wood, tile, carpet, stone, grass), and doors creak, latch and thud. Light switches click.
- Wayfinding: a minimap drawn from the floor plan, showing your position, view direction and door states. A label shows the room name, its size and floor type.

## Architecture

```
index.html               Start/pause menu and HUD markup
src/main.js              Bootstraps renderer, world, input, UI, audio; frame loop
src/world/layout.js      Single source of truth: rooms, walls + openings, doors,
                         furniture placements, lights, garden, spawn point
src/world/house.js       Builds floors, ceilings, walls (split per room so each face
                         gets the right finish), windows, doors, roof; emits collision
                         boxes and camera occluders; animates doors
src/world/furniture.js   Procedural furniture builders (front faces +Z) + footprints
src/world/exterior.js    Lawn, path, porch, fence, trees, hedges, bench, sky
src/world/lighting.js    Sun, hemisphere light, ceiling fixtures, per-room light switch
src/world/materials.js   Shared PBR materials and world-space UV helpers
src/world/textures.js    Canvas-drawn procedural textures (seeded, cached)
src/world/dust.js        Floating dust particles
src/player/character.js  Loads the GLB character and blends Idle/Walk/Run from speed;
                         procedural fallback character if the GLB is missing
src/player/controller.js Camera-relative movement, acceleration, circle-vs-AABB collision
src/player/cameraRig.js  Third-person orbit/zoom with wall avoidance, first-person eye
                         view, smooth blending between the two
src/audio/audio.js       Synthesised ambience, positional loops and sound effects
src/render/postfx.js     EffectComposer chain: GTAO -> bloom -> output -> SMAA
src/ui/hud.js            Room label, prompts, toasts, minimap
tools/blender/make_character.py  Headless Blender script that builds the character
public/models/character.glb      Output of that script, loaded at runtime
```

Data flow: `layout.js` describes the house once. The meshes, the collision boxes, the minimap and the room labels are all derived from it, so moving a wall or a sofa updates every one of them together. Collision is 2D on the floor plane. The player is a circle, and every obstacle is an axis-aligned box. Doors switch between a box that fills the doorway (closed) and a thin box along the open leaf.

### The Blender character

`tools/blender/make_character.py` builds a stylised character in Blender. It creates the meshes, an armature with 15 bones, rigid skinning, and three in-place looping actions (Idle, Walk, Run), then exports `public/models/character.glb`. The runtime loads that file with three.js `GLTFLoader`. A shared gait phase drives the Walk and Run clips, keeping the stride matched to ground speed and timing the footstep sounds. To rebuild it:

```bash
npm run character
```

This works on Windows, macOS and Linux. It finds Blender in the standard install folders (for example `C:\Program Files\Blender Foundation\Blender 5.2\blender.exe` or `/Applications/Blender.app`) or on the PATH. If Blender is installed somewhere else, set `BLENDER` to the executable's full path first (PowerShell: `$env:BLENDER="D:\Apps\Blender\blender.exe"; npm run character`). If `character.glb` is missing or fails to load, the app logs a warning and uses a built-in procedural stand-in, so it always launches.

## Fallbacks

- No `character.glb`: a procedural character is used and a note appears on the start screen.
- No Web Audio: the app runs silently and says so on the start screen.
- No WebGL 2: the start screen explains that the browser or GPU is unsupported.
- Slower machines: integrated or software GPUs (Intel UHD/Iris, AMD Radeon integrated graphics, Microsoft Basic Render Driver) start on Low automatically. On other GPUs, if High averages under 32 fps during the first seconds of play, the app switches to Low once and says so. Low turns off AO and bloom, renders at 1× pixel ratio and uses smaller shadow maps. Choosing a quality yourself in the menu turns the automatic switching off.
- Mouse capture refused by the browser: drag with the left mouse button to look around, or use the arrow keys.

## Known limitations

- Single storey only: there are no stairs or vertical movement, and the floor is flat everywhere.
- Collision boxes are axis-aligned, so items placed at 45° (two armchairs) collide slightly wider than they look. The character never collides with small objects on tables.
- The character is stylised and built from simple shapes. It has walk, run and idle animations but no turn-in-place or door-opening animations.
- Point-light shadows (living room and dining lights) refresh four times a second to save GPU time, so the character's shadow from those two lights trails slightly behind movement. The sun's shadows update every frame.
- Desktop only: there are no touch controls.
