# Grove · Species comparison

Each row compares the original Code Frames canvas with the Three.js front projection for seed 0 and the Source shape profile. The branch and twig leaf counts matched the source for all 16 entries. The painted background fill, additional sprays and decorative wood are excluded from those counts.

| Species | Key | Branches | Twig leaves | Original pixels | 3D pixels | Shared pixels | Overlap |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Study oak | oak | 4700 | 19061 | 216694 | 214356 | 205752 | 91.3% |
| Linden | linden | 2960 | 10974 | 165439 | 162626 | 152469 | 86.8% |
| Poplar | poplar | 1916 | 8180 | 103563 | 100854 | 93583 | 84.4% |
| Spreading tree | spread | 2492 | 7133 | 124410 | 122259 | 115429 | 88.0% |
| Birch | birch | 2192 | 9680 | 125332 | 122792 | 112904 | 83.5% |
| Pine | pine | 2800 | 13761 | 124482 | 135287 | 118172 | 83.5% |
| Fir | fir | 2914 | 12868 | 148167 | 147841 | 141262 | 91.3% |
| Autumn | autumn | 3658 | 13930 | 183856 | 182850 | 175270 | 91.6% |
| Faded | faded | 2433 | 8747 | 142533 | 139769 | 131319 | 87.0% |
| Gold | gold | 3255 | 12699 | 177273 | 176137 | 166614 | 89.2% |
| Leaning tree | lean | 2218 | 8218 | 122200 | 121400 | 114608 | 88.8% |
| Teal | teal | 3556 | 13653 | 177252 | 175489 | 167852 | 90.8% |
| Red maple | rust | 2329 | 8545 | 129815 | 128788 | 121856 | 89.1% |
| Hero tree | hero | 6432 | 26518 | 228397 | 227511 | 219923 | 93.2% |
| Shrub | shrub | 1700 | 8008 | 67780 | 68714 | 65100 | 91.2% |
| Dry shrub | shrubDry | 1178 | 5635 | 41931 | 43410 | 40583 | 90.7% |

Both masks use 720 × 1280 pixels and count alpha above 127 as foreground. Overlap is the shared foreground area divided by the union. It includes gaps in the crown and ignores colour. Browser rasterisation can slightly affect the scores. The side and top views have no 2D ground truth.

The upstream render uses buildTree from Code Frames revision 7e59cefd1a16e7b5cf2521367f014e96ebb88dc1. Run `npm run portable` followed by `npm run compare` to repeat this measurement.
