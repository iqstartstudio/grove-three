# Grove for Three.js

Build wind-animated trees, shrubs and meadows from a seed. Grove ports the procedural illustration techniques of [Code Frames](https://github.com/code-frames/codeframes-anime-scenes) to Three.js, with 16 species, a tree inspector and a hillside you can orbit.

[Open the viewer](https://iqstartstudio.github.io/grove-three/) · [Download the offline viewer](https://github.com/iqstartstudio/grove-three/releases/download/v1.0.0/Grove.html) · [Release files](https://github.com/iqstartstudio/grove-three/releases/tag/v1.0.0)

![The summer grove with a winding path, oak, flowering grass and a distant tree line](docs/forest.png)

## Run locally

Use Node 24 and npm. After cloning the project, run these commands in its root directory and open the address Vite prints.

```sh
npm ci
npm run dev
```

For offline use, download **Grove.html** from the release and open it in a WebGL 2 browser with hardware acceleration. The fonts, scripts, reference images and third-party notices are embedded.

In **Meadow controls**, try **Autumn** and **12 trees**. Choose **Balanced** for the denser 50-tree scene. Use **Export tree · GLB** for the foreground tree. The tree inspector shows growth, lighting, wind and the original species comparisons.

## Use Grove in another project

Install the compiled ES modules and TypeScript declarations from the release. Three.js is a peer dependency. TypeScript users should also install `@types/three@0.187.0`.

```sh
npm install three@0.187.0 https://github.com/iqstartstudio/grove-three/releases/download/v1.0.0/grove-three-1.0.0.tgz
```

For a Three.js scene with a perspective camera and WebGL renderer, use metres, Y up and a camera far plane of at least 185. The example below assumes the camera aspect and renderer size already match the viewport.

```ts
import { createEnvironment } from 'grove-three'

camera.position.set(0, 2.38, 8.7)
camera.lookAt(0, 1.63, -2.1)
const env = createEnvironment({
  camera, seed: 42, preset: 'summer-afternoon', quality: 'balanced',
  wind: { direction: [1, 0], strength: 1 },
  forest: { count: 40, mix: { oak: 0.7, linden: 0.2, gold: 0.1 } },
})
scene.add(env.group)
renderer.setAnimationLoop(ms => {
  env.update(ms / 1000)
  env.render(renderer, scene, camera)
})

// When leaving the scene, call renderer.setAnimationLoop(null) and env.dispose().
```

See the running [tree and hedge](https://iqstartstudio.github.io/grove-three/examples/tree.html) and [autumn forest](https://iqstartstudio.github.io/grove-three/examples/forest.html) examples. Their [source files](examples/) import the same [public API](src/index.ts) directly. Vite also serves them at `/examples/tree.html` and `/examples/forest.html`.

### Individual assets

```ts
import { createTree, createBush, createField, registerSpecies, exportGLB } from 'grove-three'

registerSpecies('round', { cy: 550, rx: 265, ryT: 255, ryB: 245, fork: 835 })
const oak = createTree('oak', { seed: 3, height: 8, girth: 1.9, lod: 'auto' })
const hedge = createBush('shrubDry', { seed: 2 })
hedge.position.set(-2, 0, 1)
scene.add(oak, hedge)
const wind = createField({ direction: [1, 0], strength: 1 })
function animate(seconds: number) {
  oak.update(wind, seconds, camera)
  hedge.update(wind, seconds)
  renderer.render(scene, camera)
}
const bytes = await exportGLB(oak) // ArrayBuffer in a browser
```

- Each visual factory returns a Three.js group with `dispose()`. Dispose the owner when you remove an asset. The environment owns its children. The caller owns the camera, scene and renderer.
- `createEnvironment` accepts `summer-afternoon`, `summer` or `autumn`. Autumn uses amber foliage, dry shrubs, warmer grass and a warm finish. Without a forest, the clearing has one tree. `forest.count` adds trees around it. A seeded shuffle varies placement, scale, heading and three variants per species. Default weights are 7:2:1 for oak, linden and gold in summer, or autumn, rust and faded in autumn.
- Pass the camera at construction or to `env.update(seconds, camera)` for live detail selection. The fallback is the Trail position. `env.render` draws to the screen, includes the enabled effects and returns triangle and draw-call totals. Use `renderer.render(scene, camera)` directly for a scene without the screen effects. Edit `env.fx` before updating. Use `sky: false` outside the browser to skip cloud painting.
- `createTerrain`, `createGrassField`, `createSky(seed)` and `createProps(terrain)` work independently. Call `update(wind, seconds)` on sky and props, and include the camera for grass. `createPath(seed).exclude` is a grass exclusion function.
- `registerSpecies` accepts plain shape data in the [source coordinate system](src/tree/species.ts). Bark and leaf palettes default to grey and green. Use `speciesIds()` for registered names.
- **GLB export** uses Three.js GLTFExporter in a browser. Trees export at full detail in their rest pose, even from distant views. The output has standard materials, colored polygonal leaves and root-local transforms. The shader wind, procedural bark, sky and post-processing stay in the viewer. Exporting a whole environment is heavier and approximates grass with triangles, omitting flower and seed heads.

### Detail levels and performance

`lod: 'auto'` changes the tree with distance from the camera. Use `full`, `reduced` or `impostor` to lock a level. The default distance thresholds are 1.85 and 5.4 tree heights. Override them with `distances: [near, far]`. The environment tunes these thresholds by preset and placement. Look up the active level with `tree.currentLOD()`.

Full trees use tapered tubes and individual cutout leaves. Reduced trees use camera-facing strips along the same branch paths with one in eight foliage cards scaled up. Distant trees use four baked views generated from their own 3D branches and leaf samples. These silhouettes are static and switch at discrete angles. Steep overhead views automatically keep 3D branches. Matching species, seed and girth share geometry across heights. Each instance has its own wind state. Disposing the last instance frees the shared resources.

The following is one measured run in headless Edge on Intel Iris Xe, using a 1920 × 1080 canvas, seed 42, Trail camera, 50 additional trees and eight shrubs. The script counts animation frames for about 4.5 seconds after warming up. Counts come from the renderer and include enabled shadow and finishing passes. The camera culls off-screen geometry. Performance varies with the view, GPU and browser.

| Quality | Grass blades | Triangles | Draw calls | Average fps |
| --- | ---: | ---: | ---: | ---: |
| High | 50,000 | 1,637,726 | 245 | 36.4 |
| Balanced | 50,000 | 870,690 | 165 | 60.0 |
| Low | 16,000 | 292,240 | 137 | 60.0 |

Balanced keeps the foreground oak at full detail in the Trail view, reduces grass segments earlier, and skips multisampling, cast shadows, bloom and near blur. Low also simplifies more trees and skips dust and grain. Both keep contact shade. The initial build and first use of a new detail level can pause playback while the CPU generates geometry.

## Hillside meadow

The viewer starts at seed 42 with an oak, eight green and dry shrubs and 50,000 grass blades. **Trail**, **Grass level**, **Fence** and **Overhead** recall camera positions. Drag to orbit, scroll or pinch to zoom. The wind slider pauses on a frame. Use **Meadow controls** to change the seed, grass count, wildflowers, shrubs, path, wind strength and direction. Switch to 16,000 blades for a lighter scene. Rebuilding the ground or plants can briefly pause the viewer.

### What to look for

- Choose **Fence** and press **Gust** to see the red cloth lift at 7.85 seconds. A broken rail swings from one end and a loose rail rattles in strong gusts. The same wind moves the cross-arms of seven poles and the 18 spans of wire attached to them. The fence and poles from Forest follow the right side of the Hillside trail to keep the oak visible.
- Choose **Trail** and drag the wind slider to **15.2 s**. A cloud shadow crosses the terrain from 12.9 to 17.5 seconds in each 24-second loop. Open **Meadow controls → Light and shade** and switch **Cloud shadow** off and on to compare the same frame. The band moves through world space independently of the painted clouds.
- Open **Sky and scenery** to isolate the sun, clouds, layered hills and props. The viewer draws the original procedural cumulus painter onto transparent textures and places the clouds at different depths. The sky retains seed 42 when the meadow seed changes, so the background stays consistent.
- Use **Light and shade** to inspect the golden rim, cool crown interiors, haze, sky light, cast shadows, contact shade, sunbeams and dust. **Finish** controls bloom, near focus blur, colour grading and film grain.

### Terrain and rendering

The path follows a Catmull–Rom spline across a 56 m square heightfield. The two wheel ruts affect height and colour. The grass mask, shader and 700 pebbles share its sampled edges. Grass covers a central 24 m square with a tapered border. A few blades can bend over the track while their roots remain outside. Beyond the terrain, three layers of hazy ridges and a distant conifer line surround the meadow.

Each four-metre chunk contains instanced ribbons and separate geometry for seed heads and five-petal flowers. The reference probabilities are 74% thin grass, 16% wide leaves, 6.5% seed stalks and 3.5% flowers. A quadratic curve positions every ribbon and its head. The shader adds wind ripples, warm highlights and distance haze. Beyond nine metres the ribbons use two segments instead of four. Beyond 17 metres the chunk skips heads and draws half its stems. Three.js culls chunks outside the camera frustum.

The default clearing submitted **930,830 triangles in 139 draw calls** at 1920 × 1080 with High quality. The panel reports the actual frame and counts plants at each detail level.

**Tree inspector** opens the earlier wind study. From there, **Species sheet** shows all 16 models and **Meadow** returns to the landscape.

### Build a meadow in an existing Three.js scene

```ts
import { createTerrain } from './src/meadow/terrain.ts'
import { createGrassField } from './src/meadow/grass.ts'
import { createBush } from './src/meadow/bush.ts'
import { createProps } from './src/meadow/props.ts'
import { createSky } from './src/meadow/sky.ts'
import { createField } from './src/wind.ts'

const terrain = createTerrain({ seed: 42, path: true })
const hedge = createBush('shrubDry', { seed: 2, height: 0.95 })
hedge.position.set(3, terrain.heightAt(3, 0)!, 0)
const grass = createGrassField({
  terrain, count: 50000, seed: 42,
  bounds: { minX: -12, maxX: 12, minZ: -14, maxZ: 10 },
  exclude: terrain.trail.exclude,
  density: (x, z) => Math.hypot(x - 3, z) < 0.45 ? 0 : 1,
})
const air = createField({ direction: [1, 0], strength: 1 })
const props = createProps(terrain)
const sky = createSky(42)
scene.add(terrain, hedge, grass, props.group, sky.group)

function updateMeadow(seconds: number) {
  props.update(air, seconds)
  sky.update(air, seconds)
  hedge.update(air, seconds)
  grass.update(air, seconds, camera)
}

function disposeMeadow() {
  props.dispose()
  sky.dispose()
  grass.dispose()
  hedge.dispose()
  terrain.dispose()
}
```

Use a camera far plane of 185 metres or more for the sky. See [stage.ts](src/meadow/stage.ts) for the full scene, including shadow casters on layer 1, dust motes and the depth-based effects in [finish.ts](src/meadow/finish.ts).

The grass factory also accepts a static Three.js Mesh as `terrain`. It samples the highest triangle at each XZ location in world space. Add the resulting field directly to the scene and regenerate it if the mesh moves. The optional density function returns an acceptance probability from 0 to 1. The exclusion function returns true for blocked points. A bounded sampler can return fewer blades if the masks leave too little room. Read `grass.count`, `grass.kinds` and `grass.chunkCount` for the generated totals. A shader that changes the surface after sampling needs a corresponding CPU height function.

## Wind study

The inspector opens on the study oak at 4.1 seconds. Playback starts automatically unless the browser requests reduced motion. Drag the **Wind** slider to pause on a frame. **Gust** jumps to 7.85 seconds and preserves the play or pause state. On narrow screens, open **Tree controls** to change species and wind settings.

- **Hillside loop** repeats every 24 seconds. It carries gust tails into the next cycle and blends the breeze, turbulence and oscillations over the last three seconds. **Hillside once** uses the original field and stops at 24 seconds. Scrub to zero to see it from the start.
- **Strength** scales the motion from 0% to 150%. At 0% the tree rests in its original pose. The desktop chart plots the gust and the slower species response at the trunk. **Direction** runs from −180° to 180°. Zero points along world +X and 90° points along +Z. Orbiting keeps the wind fixed in the scene.
- Pause at a gust and switch between Birch, Study oak, Pine, Hero tree and Shrub to compare all five responses. Birch bends readily. The oak recovers slowly. The pine trunk bends above 66% of its height. The hero trunk stays planted. Shrub stems and leaves follow a single cloth wave.
- **Shed leaves** lets a small seeded selection of outer leaves tumble downwind in strong gusts. Disable it to examine twig attachments. Shrubs never shed. **Display and lighting** includes the moving shadow and skeleton views. **Growth replay** runs independently of the wind.
- The species sheet stays still for review. **Compare** in the inspector captures the current pose. Use 0% strength to reproduce the static silhouette measurements.

The wind field comes from the original `hillside/wind.ts`. Its single-pass fast and lagged values matched the upstream functions across 72,000 combinations of position, time and response class. The 3D motion adapts the original 2D strips and painted clusters to joints, rigid tube rings and instanced leaves. The comparisons validate the field and the static shapes. Visual motion and frame rate depend on the GPU. Hardware acceleration is recommended.

## Species sheet

1. Select **Species sheet** to open **3D models**. Drag a tree to turn all models together. On touchscreens, drag horizontally to turn or swipe vertically to scroll. **Front**, **Side** and **Top** reset the angle. On larger desktop screens, **Fit all** places the complete collection in a four-by-four grid.
2. Select **Compare**. Each original Canvas 2D render is on the left and its live Three.js model is on the right. This mode starts in front view. The original stays fixed when the models rotate. **Originals** shows the source renders alone.
3. Select a species to open the full inspector with its default palette and geometry. **Species sheet** returns to the grid. **Tree inspector** reopens your last inspection. The sheet always uses seed 0 and the Source shape profile.
4. In the inspector, **Compare** puts the selected species’ seed-0 original beside a front projection of your current model, including any changes to seed, lighting or growth. **Reset scene** restores the full seed-0 source oak.

All views use the same procedural growth library. The sheet uses the upstream drawing scale, with one common scale factor per grid layout and the trunk base aligned at source coordinates (337, 1066). It preserves the relative sizes in the original species study. The inspector instead fits one nominal 8 m tree or 2 m shrub at a time. The upstream component presents eight entries per page. This viewer keeps all 16 on one scrollable sheet.

### Comparison results

See [the per-species measurements](COMPARISON.md). All 16 branch and twig leaf counts agree with the original engine. Silhouette overlap compares the foreground masks in a fixed front projection. It does not measure colour or fidelity at other angles. Look at Pine for a denser 3D silhouette, Birch for small gaps between leaves, and Hero tree for the additional surface roots. The source species sheet renders the hero without its scene-specific roots.

### Inspector controls

- Drag to orbit, scroll to zoom and right-drag to pan. On touchscreens use two fingers to pan or zoom. Choose **Trunk** for bark detail.
- Change the **Sun angle**, **Core shading**, **Rim light**, **Leaf colour** or **Leaf size**. Changing species restores its default palettes and girth. The accent palette remains when you change the main leaf colour.
- Play or scrub **Growth**. Compare **Full tree**, **Wood only**, **Wireframe** and **Skeleton**. Expand **Trunk and bark** or **Debug layers** for the earlier controls.

### Reading the counts

Branch and leaf totals follow the growth step, including when their layers are hidden. Branches exclude the trunk and decorative wood. The seed-0 source oak has 4,700 branch segments and 19,061 twig leaves. Larger interior leaves and 250 leaves on eight lower sprays bring the total to 20,851 leaf cards. The wood and foliage take two draws in the main pass, with 44,712 and 41,702 triangles respectively. The viewer's lower counters include the rest of the scene and any shadow pass drawn that frame. Wireframe mode reports lines.

## Development commands

In PowerShell, use `npm.cmd` if your execution policy blocks npm scripts.

| Command | Purpose |
| --- | --- |
| `npm test` | Run the reference, topology, repeatability, registration, debug layer, wood, leaf attachment, palette, sheet alignment and resource disposal tests. |
| `npm run test:wind` | After `npm run portable`, check playback, direction, seeking, stillness, all five responses and the loop boundary in headless Edge. |
| `npm run test:meadow` | After `npm run portable`, check all four cameras, effects, cloud shadow, animation, controls, mobile layout and navigation in headless Edge. |
| `npm run test:release` | After `npm run portable`, measure the three presets at 1080p and load the exported oak with GLTFLoader. |
| `npm run library` | Build the JavaScript library and declarations in `lib/`. Use `npm pack` to create a local tarball. |
| `npm run check` | Run the strict TypeScript check. |
| `npm run build` | Type-check and bundle the served app into `dist/`. |
| `npm run preview` | Serve the latest production build locally. |
| `npm run portable` | Create `dist/Grove.html` with scripts, fonts, reference images and licences embedded. Run this after the regular build, which clears `dist/`. |
| `npm run compare` | Open the portable build in headless Edge, compare all 16 masks and counts, and rewrite `COMPARISON.md`. |
| `npm run references -- <clone-path>` | Regenerate the bundled originals from a local Code Frames Git clone containing the pinned revision. |

Browser checks and the comparison scripts default to Microsoft Edge. Set the environment variable `BROWSER_CHANNEL` to `chrome` for installed Chrome. The viewer itself works in WebGL 2 browsers without Playwright.

### Reference provenance

`scripts/references.mjs` reads the original `paintTree2.ts` and `species.ts` at Git revision `7e59cefd1a16e7b5cf2521367f014e96ebb88dc1`. It calls the original `buildTree(0, SPECIES[id])` at 1440 × 2560, then downsamples to transparent 720 × 1280 PNGs in `src/references/`. The PNGs are used only for the original sides of the comparisons. The 3D sheet in `src/sheet.ts` and `src/sheetModel.ts` draws real wood and instanced foliage using a shared WebGL renderer and one orthographic camera per species. It builds the models progressively, reuses the last frame while idle and releases all owners on disposal.

## Programmatic use

For an existing Three.js scene, add both meshes and give them the same sun direction and growth step.

```ts
import { Vector3 } from 'three'
import { growSkeleton } from './src/tree/grow.ts'
import { createWood } from './src/tree/wood.ts'
import { createFoliage } from './src/tree/foliage.ts'
import { createField, treeWind } from './src/wind.ts'

const tree = growSkeleton('oak', { seed: 0, height: 8, profile: 'source' })
const air = createField({ preset: 'loop', direction: [1, 0], span: 32, strength: 1 })
const motion = treeWind(tree)
const wood = createWood(tree, motion)
const foliage = createFoliage(tree, motion)
const sun = new Vector3(-0.55, 0.7, 0.55)
const step = tree.steps
wood.apply({ bark: 'grey', details: true, wireframe: false, canopyShade: 1, step, sun })
foliage.apply({ ramp: 'green', scale: 1, rim: true, core: true, step, sun })
scene.add(wood.mesh, foliage.mesh)

// Call before each render. Use absolute seconds, including when scrubbing.
function update(seconds: number) {
  wood.mesh.updateWorldMatrix(true, false)
  motion.update(air, seconds, wood.mesh.matrixWorld)
}

// When removing the tree, call foliage.dispose() and wood.dispose().
```

Share `air` between trees and create one `motion` per tree. Parent the wood and foliage together and keep their local transforms identical. Use upright trees with uniform scaling. Gusts take 0.8 seconds to cross one span in metres. `air.at(x, z, seconds, 'heavy')` gives the scaled fast and lagged wind at a world position. If the renderer disables automatic shadow updates, set `renderer.shadowMap.needsUpdate = true` after each change.

The CPU samples 49 points along the wind axis through each crown. The vertex shaders interpolate the field at the cluster pivots. Both the visible and shadow passes use the same offset function. Leaf bases interpolate between the two displaced wood endpoints, including on foreground sprays. Seeking recalculates airborne travel by integrating the field from release. It never advances a particle using the previous frame.

## Implementation

- **Leaf growth** in `src/tree/leaves.ts` resumes the original random sequence after colonisation. The raw samples preserve positions, angles, sizes, values, cluster assignments and accents. The painter offsets its leaves and overlaps extra brush strokes. In 3D, each card starts at the sampled fraction along its own twig. Its orientation uses the offset and source angle. Card dimensions compensate for the projected area of the painted layers.
- **Inner leaves and sprays** use actual twig attachments. `sprays.ts` connects the lower sprays to nearby wood and shares the resulting stems with the foliage builder. The upstream layout supplies eight sites even though the hero requests 13. Larger dark leaves fill the interior. Gaps between the cutouts reveal the scene naturally. Small gaps, colours and edges differ from the original 2D composite.
- **Rendering** in `foliage.ts` uses one InstancedMesh per crown. The alpha-tested masks are rasterised from quadratic paths in `leafTextures.ts`. Needles use the same family of masks with the source needle proportions. The shadow shader uses the same cutout and attachment. Leaf normals combine the crown direction with the direction from the cluster centre. The shader removes the fixed screen-space light from the baked value, adds live world lighting and samples a DataTexture with ten nine-stop ramps. It keeps the original tier, patch and underside variation. The materials support partial camera facing, warm rim light and cool interior shading. Each instance stores its pivot, attachment endpoints and phase for wind animation.
- **Playback** uses a growth-ordered prefix of the instance buffers. Changing the step, ramp, scale or lighting does not rebuild the crown. The wood and leaf owners release their own geometry and materials. The leaf owner also releases both textures, the instance buffer and the shadow material.

- **Geometry** in `src/tree/paths.ts` and `woodGeometry.ts` follows the thickest continuing child through a fork. Tapered rings use parallel transport, with 12 sides around the trunk and 3–5 on twigs. Branch radii use half the incoming tip width, with a short collar at side branches. Trunk lean and curve meet the original fork. Closed tubes overlap inside their parent at junctions. The resulting mesh contains intersecting components. Fabrication would require welding the intersections. Growth playback temporarily caps newly exposed rings.
- **Bark** in `src/tree/bark.ts` uses four five-stop palettes and periodic shader noise along each branch. No texture files are needed for the wood. The shader takes a world-space direction toward the sun. The separate ground plane in the viewer receives the shadow and hides the buried ends of roots.
- **Resources** in `src/tree/wood.ts` belong to the returned object. Supply a positive `girth` in the settings to override the species default. Changing girth rebuilds and disposes the old geometry. Palette and light changes reuse the mesh. Changing the growth step updates the index buffer and draw range.
- **Growth data** lives in `src/tree/grow.ts`. Each node stores its parent index, number of children, incoming segment widths, cluster ID and growth step. The root has parent −1. A segment runs from `nodes[node.parent].position` to `node.position`. The pivots map links a cluster root index to its attachment node index. The attractor field records the removal step or −1 if unreached.
- **Scale** uses metres with Y up and the root at the origin. Defaults are 8 m for trees and 2 m for shrubs. Nominal height is measured to the unperturbed crown top. Lobes and seeded shape variation affect the actual extent. The original Y-down coordinates are retained in `raw`.
- **Profiles** use the same seeded growth process. The library default `balanced` starts the trunk at x = 337 and drops the fixed left/right width multipliers. The `source` profile restores x = 341 and those multipliers. Both support an explicit `trunkX` in source units. The seed-0 oak has 4,689 branches and 128 cluster pivots in balanced mode, or 4,700 and 134 in source mode. Both accept 1,500 attractors.
- **Tests** compare 20 SHA-256 records obtained from the original engine at commit `7e59cefd1a16e7b5cf2521367f014e96ebb88dc1` using Node 24. Each record covers the ordered raw attractors, both 3D endpoints, both widths, cluster ID and iteration for each non-trunk segment. Each fixture also checks a separate hash of all raw twig leaf samples from the same run. The original hash excludes the painter’s extra fill and foreground layers.

See the [Phase 1 source review](REVIEW.md) for the original engine analysis. Growth, species, noise functions, trunk dimensions, leaf outlines and colour palettes are adapted from Code Frames under the [MIT licence](LICENSE-Code-Frames.txt). All original comparison images come from its Canvas 2D renderer. Third-party notices are under `public/licenses/` and embedded in the standalone HTML.
