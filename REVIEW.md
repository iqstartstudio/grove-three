# Phase 1 · Source review

The best starting point for the 3D port is [the private growth routine](https://github.com/code-frames/codeframes-anime-scenes/blob/7e59cefd1a16e7b5cf2521367f014e96ebb88dc1/engine/anime/tree/paintTree2.ts#L151), before drawing begins. It already calculates both ends of each branch in three dimensions. The public [growth log](https://github.com/code-frames/codeframes-anime-scenes/blob/7e59cefd1a16e7b5cf2521367f014e96ebb88dc1/engine/anime/tree/paintTree2.ts#L763) keeps only the two screen coordinates of each endpoint and one mean depth per segment. Reconstructing the tree from that log would flatten the individual branches and break joints when the camera moves.

Reviewed [Code Frames at 7e59cef](https://github.com/code-frames/codeframes-anime-scenes/tree/7e59cefd1a16e7b5cf2521367f014e96ebb88dc1) on 13 December 2026. The review covers the README, licence, main guide, five component guides, all 14 files under `engine/anime`, and the sample composition registry. The checkout was left unchanged.

## What ships upstream

The repository is a collection of TypeScript and Canvas 2D drawing routines with Remotion components. It has no package manifest or standalone app. The main guide reports testing with React 19 and Remotion 4.0. The [example registry](https://github.com/code-frames/codeframes-anime-scenes/blob/7e59cefd1a16e7b5cf2521367f014e96ebb88dc1/engine/Root.example.tsx) defines Hillside at 1920 × 1080 for 24 seconds, Forest at 1280 × 720 for 8 seconds, their stills, two eight-slot species sheets and eleven wind studies. Forest supports a deep mood and stepped time, but the additional named compositions mentioned in the tree guide are absent from the example registry.

| Reference | What to preserve |
| --- | --- |
| [Tree engine](https://github.com/code-frames/codeframes-anime-scenes/blob/7e59cefd1a16e7b5cf2521367f014e96ebb88dc1/engine/anime/tree/paintTree2.ts) and [species](https://github.com/code-frames/codeframes-anime-scenes/blob/7e59cefd1a16e7b5cf2521367f014e96ebb88dc1/engine/anime/tree/species.ts) | Crown tests, attraction point sampling, parent graph, pipe widths, pivot assignments, ten nine-stop ramps and four bark palettes. |
| [Hillside wind](https://github.com/code-frames/codeframes-anime-scenes/blob/7e59cefd1a16e7b5cf2521367f014e96ebb88dc1/engine/anime/hillside/wind.ts) and [tree motion](https://github.com/code-frames/codeframes-anime-scenes/blob/7e59cefd1a16e7b5cf2521367f014e96ebb88dc1/engine/anime/hillside/trees.ts) | The eleven gusts and five response classes match the brief. One displacement field moves structural wood and cluster pivots. Shrubs sway as a single mass. |
| [Hillside composition](https://github.com/code-frames/codeframes-anime-scenes/blob/7e59cefd1a16e7b5cf2521367f014e96ebb88dc1/engine/anime/hillside/paintHillside.ts), [clouds](https://github.com/code-frames/codeframes-anime-scenes/blob/7e59cefd1a16e7b5cf2521367f014e96ebb88dc1/engine/anime/hillside/clouds.ts), [grass](https://github.com/code-frames/codeframes-anime-scenes/blob/7e59cefd1a16e7b5cf2521367f014e96ebb88dc1/engine/anime/hillside/grass.ts) and [roots](https://github.com/code-frames/codeframes-anime-scenes/blob/7e59cefd1a16e7b5cf2521367f014e96ebb88dc1/engine/anime/hillside/hero.ts) | Use these for the afternoon palette, crown shading, four tree groups, paths, tufts, three overlapping cloud masses and four hero roots. |
| [Forest](https://github.com/code-frames/codeframes-anime-scenes/blob/7e59cefd1a16e7b5cf2521367f014e96ebb88dc1/engine/anime/forest/paintForest.ts) and [meadow props](https://github.com/code-frames/codeframes-anime-scenes/blob/7e59cefd1a16e7b5cf2521367f014e96ebb88dc1/engine/anime/forest/meadowSet.ts) | Fence, swinging and rattling rails, rag and seven poles with three wires. These appear in the meadow. Hillside does not draw them. |

## Original oak measurements

The viewer's **Oak reference** opens the PNG exported from upstream `buildTree(0, STUDY)` in Edge. It is a 1440 × 2560 transparent canvas rendered at two pixels per tree unit. It stays outside the WebGL scene. The nominal crown top is at y = 248, or 818 units above the painted ground.

| Seed 0, unmodified oak | Measured |
| --- | ---: |
| Accepted attractors | 1,500 |
| Returned branch segments, excluding the painted trunk | 4,700 |
| Last colonisation index, starting at 0 | 66 |
| Registered cluster pivots | 134 |
| Twig leaves, before extra paint passes | 19,061 |
| Accepted far leaves | 1,444 |
| Accepted sky holes | 157 |

These are **source measurements**, independent of the calibration model. I ran the original functions after stripping TypeScript annotations, with the default species and seed. Counts come from `LAST_A.length`, items returned by `grow()` split by kind, `PIVOTS.size`, `farLeaves().length` and `speckList().length`. Removing screen-oriented terms in 3D will change rejection sampling and the downstream random sequence. Use the counts to check the unmodified algorithm first.

## Differences that affect the port

| Topic | Observed behaviour and implication |
| --- | --- |
| Species | The brief correctly flags the README's count of 15. There are **16 keys** including `hero` and both shrubs. The `oak` key maps to `STUDY`, whose internal ID is `study`. Use the registry key for lookup and wind. The current Hillside replaces `lean` with a second linden despite the header comment. |
| Root and fork | The painted anchor is (337, 1066). The [skeleton starts](https://github.com/code-frames/codeframes-anime-scenes/blob/7e59cefd1a16e7b5cf2521367f014e96ebb88dc1/engine/anime/tree/paintTree2.ts#L168) at (341, 1064, 0), adds 0.004 units of x drift per unit of rise, then applies lean and curve. The last study trunk node is (341.84, 854, 0), two units below the nominal fork at 852. The trunk is drawn separately. Retain the nodes and connect the tube to the actual fork. |
| Envelope | In [envD](https://github.com/code-frames/codeframes-anime-scenes/blob/7e59cefd1a16e7b5cf2521367f014e96ebb88dc1/engine/anime/tree/paintTree2.ts#L131), variant width affects x alone, height affects only the upper half, and z retains its own radius. The lower opening is enabled by default unless `open === false`. The original lobes depend on the x/y angle, and tier droop uses horizontal x distance. A radial replacement would change silhouettes. |
| Hero limits | [Three side-limb tests](https://github.com/code-frames/codeframes-anime-scenes/blob/7e59cefd1a16e7b5cf2521367f014e96ebb88dc1/engine/anime/tree/paintTree2.ts#L193) follow the leader. Setting `limbs: 4` adds no fourth side limb. The [foreground list](https://github.com/code-frames/codeframes-anime-scenes/blob/7e59cefd1a16e7b5cf2521367f014e96ebb88dc1/engine/anime/tree/paintTree2.ts#L522) contains eight templates. The [wind-piece loop](https://github.com/code-frames/codeframes-anime-scenes/blob/7e59cefd1a16e7b5cf2521367f014e96ebb88dc1/engine/anime/tree/paintTree2.ts#L737) requests 13 for hero, leaving five empty canvases. Preserve the eight visible bunches. |
| Wood | [Trunk scaling](https://github.com/code-frames/codeframes-anime-scenes/blob/7e59cefd1a16e7b5cf2521367f014e96ebb88dc1/engine/anime/tree/paintTree2.ts#L393) applies the flare only when `girth` is set. With it, the painted trunk skips the usual horizontal `tw` scaling. Branch thickness still uses `tw`. Segment widths also have minima and terminal taper after pipe scaling. |
| Leaves | [Leaf placement](https://github.com/code-frames/codeframes-anime-scenes/blob/7e59cefd1a16e7b5cf2521367f014e96ebb88dc1/engine/anime/tree/paintTree2.ts#L253) chooses left or right randomly each time. It also checks y below the numeric threshold of fork minus 24, or 1060 for shrubs. Leaf depth is the child node's z plus jitter. Store the actual segment attachment separately in 3D. The stated 2,600 far leaves and 380 holes are candidate budgets before filtering. |
| Wind | [Hillside motion](https://github.com/code-frames/codeframes-anime-scenes/blob/7e59cefd1a16e7b5cf2521367f014e96ebb88dc1/engine/anime/hillside/trees.ts#L88) allows the normalised height to reach 1.15, signs the cluster set by pivot orientation, and scales the hero's delayed cluster wind by 0.85. [Forest](https://github.com/code-frames/codeframes-anime-scenes/blob/7e59cefd1a16e7b5cf2521367f014e96ebb88dc1/engine/anime/forest/paintForest.ts#L53) generates its own gusts with seed 4711. Hillside's wind integral clamps at about 30 seconds. Continuing indefinitely needs continuous transport across cycles. |
| Grass | The [eight Hillside bands](https://github.com/code-frames/codeframes-anime-scenes/blob/7e59cefd1a16e7b5cf2521367f014e96ebb88dc1/engine/anime/hillside/paintHillside.ts#L274) scale with a 2,920-pixel working width. Running the source's band definitions and path exclusion gives 18,712 retained blades, of which 12,447 pass the horizontal draw bounds at zero pan. The near blurred band uses only thin and wide blades. Path exclusion has a deliberately uneven edge. |
| Finishing | Hillside's 0.14 bloom is a screen blend on a reduced canvas. Forest uses 0.22 in meadow and 0.30 in deep mode. The Hillside shadow band runs from 12.9 to 17.5 seconds. The 2D focus blur follows image height. Those values need visual comparison when converting to depth-based effects. |

## Phase boundary at the time of this review

The project currently provides the viewer, a calibration fixture and the original oak reference. The requested public factories, deterministic 3D growth, GPU wind, terrain, LOD and GLB export belong to later phases. No vegetation performance claim has been made.

For Phase 2, keep the source constants and random draw order in a per-tree context. Capture true 3D nodes with parent indices, widths and pivots before they become drawing instructions. Convert to metres with the painted base as the origin and Y pointing up. Preserve a source comparison before applying the requested left/right symmetry change. See the [Phase 2 README](README.md) for the implemented profiles and comparison tests.
