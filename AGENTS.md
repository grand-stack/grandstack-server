# AGENTS.md: grandstack-server

GraphQL API over Neo4j using `@neo4j/graphql` v7 and GraphQL Yoga. Configured by environment variables and a schema file. Read [docs/how-it-works.md](docs/how-it-works.md) first, then [docs/recipes.md](docs/recipes.md) for the change you are making.

## Commands
- Run the whole stack: `cd ../grandstack && docker compose up --build` (GraphQL at http://localhost:4000/graphql).
- Local dev against a running Neo4j: `NEO4J_URI=bolt://localhost:7687 NEO4J_PASSWORD=... npm run dev`.
- Before you finish any change: `npm run lint && npm test && npm run schema:check && npm run docs:check`. `schema:check` needs a git checkout with the schema committed at `HEAD`; `docs:check` fails until you run `npm run docs:schema` after a schema change.

## Rules that are easy to get wrong
- **Build on the blocks; do not make a silo.** A new repository or setup must be made from what GRANDstack already provides (the `grandstack-server` image and its models, the `grandstack-federation` gateway, `grandstack-auth`, `grandstack-agents`, compose overlays in the `grandstack` repository), and improve a block when it falls short rather than copying or working around it. Read [building on GRANDstack](../grandstack/docs/building-on-grandstack.md) before creating a repository, a compose file, a server, a gateway or a docs structure. Providing building blocks that people shape into their own solution is a goal of the project.
- Every type, field and argument in `schema/schema.graphql` needs a `"""description"""` (lint enforces it).
- Types need `@node` (v7). New Neo4j directives need a stub in `tooling/neo4j-directives.graphql`.
- Scalar updates are `{ set: value }`. Relationship updates must be a diff, never "disconnect all then connect" ([docs/mutations.md](docs/mutations.md)).
- `contains` filters are case-sensitive. Keep `graphql` on 16.x. Pin exact dependency versions.
- Seed changes need a bumped `// seed-version`. Seed maps use bare keys. See [docs/seeding.md](docs/seeding.md).
- `MODEL` names one model; `movies` is built in and is what runs by default, at the same paths as always (`schema/`, `seed/`). Any other model is a mounted folder (`models/<name>/`). Environment variables win over a model's defaults. `READ_ONLY=true` removes every generated mutation. See [docs/configuration.md](docs/configuration.md#models).
- `SCHEMA_INTROSPECT=true` generates the schema from the live graph with `@neo4j/introspector` instead of reading `SCHEMA_PATH`; `SCHEMA_OUT` saves it for reuse (an existing file is reused, `SCHEMA_INTROSPECT_FORCE=true` re-introspects). While introspecting, `SEED` and `REFRESH_COUNTS` are forced off and ignored. See [docs/configuration.md](docs/configuration.md#introspect-an-existing-graph).
- `Person.actedCount` and `directedCount` are refreshed by a plugin after every mutation; do not maintain them by hand.
- Auth is off unless the three `AUTH_*` variables are set (they must be set together). Rules (`@authentication`/`@authorization`) belong in an extra schema file loaded with `SCHEMA_EXTRA_PATHS`; v7 pitfalls (APOC for `validate` and `DateTime`, no `@unique`, `type Mutation` not `extend`) are in [docs/schema-guide.md](docs/schema-guide.md#authentication-and-authorization-rules-in-v7). Do not expose an open server publicly.
- New code files need the copyright header (two lines: `Copyright (c) "Neo4j"` and `Neo4j Sweden AB [http://neo4j.com]`, in the file's comment syntax). Run `node ../grandstack/scripts/add-headers.mjs` (or `node ../.github/scripts/headers.mjs --root .` for one repository) to add it; `--check` lists what is missing. Generated files are exempt.

## Keep the docs true
When you change behaviour, update the matching doc in the same change: environment variables in `docs/configuration.md` and the table in `src/config.ts` tests, schema changes via `npm run docs:schema`, and new gotchas in `docs/troubleshooting.md`. `npm run docs:check` fails on a stale schema reference or a broken relative link. Diagrams are SVG files in `docs/diagrams/`: edit the SVG and its numbered legend together when behaviour changes; `npm run docs:check` fails on a missing alt text, unsafe SVG content, or legend numbers that do not match the callouts drawn.

Versioning: semver git tags with a matching image tag.
- Releases use the **release-cut** workflow (Actions tab), which sets the version in every `package.json`, tags and publishes. Do not bump versions or push tags by hand; see `grandstack/docs/releasing.md`.
- `package.json` `overrides` pin `@graphql-tools/utils` to 12.1.0 and `uuid` to 11.1.1 to clear Dependabot security alerts (the versions `@neo4j/graphql` and `@apollo/subgraph` ask for are vulnerable). Remove an override only when the dependency itself ships a patched version, and rerun the tests and the federation smoke test when you change them.
- Base images in Dockerfiles and compose files are pinned to an exact version **and** a digest (`image:1.2.3@sha256:...`), never a floating tag such as `latest` or `24-slim`, so a rebuilt image cannot silently change or be swapped. Dependabot proposes updates to both; take them through a pull request that passes CI. To pin a new image, look up the digest of the multi-arch index (not of one platform).
