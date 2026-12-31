# Repository instructions

Personal portfolio and blog for Visar Mullaj, built with Astro and deployed as
a static site to GitHub Pages at mvisi.dev on every push to `main`.

Use Bun for package management and commands. Do not commit without explicit
user approval. Questions should be followed by answers. Don't take a question
as permission to make the change.

## Code quality

Keep code simple and easy to follow; choose direct implementations over extra
layers or speculative flexibility. Avoid abstractions and components used only
once. Keep one component per file. Use `@/*` for imports from `src`.

Use concise comments to explain non-obvious intent or constraints.

## Pages and components

Pages are Astro components rendered to static HTML, with no UI framework. Keep
client JavaScript to small `<script>` tags, like the home page's WebGL
starfield, the copy button, and the navbar clock. The one exception is Fallen
star, the game in `src/lib/fallenStar`, which downloads only when it is started.

## Documentation

Update docs only when existing text becomes incorrect or a new rule or
constraint needs explaining. Make the smallest edit in the file that owns the
topic.

## Verification

Run `bun run typecheck` while working. Run `bun run lint` and
`bun run format:check` once at the end if code changed, and report any
remaining errors. CI runs the same three checks.
