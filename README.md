# mvisi.dev

My portfolio and blog, built with Astro and Tailwind. Every push to `main`
deploys it to GitHub Pages at [mvisi.dev](https://mvisi.dev).

## Development

```sh
bun install
bun run dev
```

Before pushing, run `bun run typecheck`, `bun run lint` and
`bun run format:check`. CI runs the same checks.

Blog posts live in `src/content/blog`, and projects in
`src/lib/data/projects.ts`.
