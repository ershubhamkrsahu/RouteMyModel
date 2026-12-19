# Asset credits

No model artwork, avatar, icon font, chart library or UI kit was added as a runtime dependency. All assets are local files and the app does not call any external asset provider at render time.

## Workspace avatars — DiceBear Shapes

- Source: https://www.dicebear.com/styles/shapes/
- Generator: https://api.dicebear.com/9.x/shapes/svg
- Creator: DiceBear
- License: CC0 1.0 (https://www.dicebear.com/licenses/)
- Local files: `public/avatars/shapes-1.svg` … `public/avatars/shapes-6.svg`
- Seeds: arbitrary nonsecret public seeds `rmm-orbit-1` … `rmm-orbit-6`; palette `f8f7f4,ff5800,111110,ecebe8`.
- Changes: none to the returned SVG markup. Selection is deterministic from a local workspace ID hash. No workspace identifier was sent to DiceBear.
- Credit: not required under CC0; recorded here for provenance.

## Model cover artwork — original local SVGs

- Local files: `public/art/model-01.svg` … `public/art/model-08.svg`
- Creator: RouteMyModel project (original artwork produced for this repository).
- License: CC0 1.0 dedication by the project author.
- Changes: none from original; authored directly as compact SVG files.
- Objects: orange ribbed acrylic stack, frosted donut, beveled graphite cube, golden coil, folded silver ribbon, green prism, stepped cylinder, violet faceted sphere.
- Selection: deterministic hash of workspace ID + model ID, with separate material/tint variation. No model name, date, filtered index or random value is used.

## Sources inspected but not imported

- 3dicons cube: https://3dicons.co/icons/4f52f8-cube
- 3dicons sphere: https://3dicons.co/icons/8034f3-sphere
- 3dicons about/license: https://3dicons.co/about — original set reported CC0; Pro/premium terms were not verified, so no Pro assets were downloaded.
- Mistjar 3D geometric shapes: https://mistjar.com/goodies/3d-geometric-shapes/ (404 at review time)
- Mistjar license: https://mistjar.com/license/ — prohibits redistributing images as-is; therefore no Mistjar files were committed. Used only as a visual reference for object types.

## UI/library research

- Radix primitives (MIT): https://www.radix-ui.com/primitives/docs/overview/introduction — not installed; native `<dialog>` already supplies focus containment and Escape handling once centered correctly.
- shadcn/ui (MIT): https://ui.shadcn.com/docs — no CLI init applied; it would rewrite project conventions and was not needed.
- Lucide (ISC): https://lucide.dev/license — not installed; existing `Icon` component retained.
- Playwright screenshots: https://playwright.dev/docs/screenshots and https://playwright.dev/docs/test-snapshots — used for local DOM measurement checks only; no external service involved.
