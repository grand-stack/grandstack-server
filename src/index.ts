// Copyright (c) "Neo4j"
// Neo4j Sweden AB [http://neo4j.com]
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { Neo4jGraphQL } from "@neo4j/graphql";
import neo4j from "neo4j-driver";
import { createYoga } from "graphql-yoga";
import { loadConfig } from "./config.js";
import { refreshCounts } from "./counts.js";
import { addReadOnly } from "./readOnly.js";
import { decideSchemaSource, introspectSchema } from "./introspect.js";
import { useRefreshCounts } from "./refreshCountsPlugin.js";
import { runSetupCypher, seedIfNeeded } from "./seed.js";

const config = loadConfig();
const driver = neo4j.driver(config.neo4jUri, neo4j.auth.basic(config.neo4jUsername, config.neo4jPassword));
await driver.verifyConnectivity({ database: config.neo4jDatabase });

console.log(`Model: ${config.model}`);
if (config.seed && config.seedPath) {
  const decision = await seedIfNeeded(driver, config.neo4jDatabase, config.seedPath, config.seedProbeLabel);
  const messages = {
    load: "Loaded seed",
    "skip-current": "Seed already loaded, skipping",
    "skip-foreign": `Database already has ${config.seedProbeLabel} data not loaded by this seed, skipping`,
  };
  console.log(messages[decision]);
}

// After the seed, so statements that act on seeded data (such as the federation links) also work on a fresh database
if (config.setupCypherPaths.length > 0) {
  const n = await runSetupCypher(driver, config.neo4jDatabase, config.setupCypherPaths);
  console.log(`Ran ${n} setup statement(s)`);
}

// The schema comes from a file (SCHEMA_PATH), a saved introspected schema, or a fresh introspection of the graph.
const source = decideSchemaSource({
  introspect: config.introspect,
  savedExists: config.schemaOut ? existsSync(config.schemaOut) : false,
  force: config.introspectForce,
});
const base = source.kind === "file"
  ? await readFile(config.schemaPath, "utf8")
  : source.kind === "saved"
    ? await readFile(config.schemaOut!, "utf8")
    : await introspectSchema(driver, config.neo4jDatabase);
if (source.kind === "saved") console.log(`Using saved introspected schema at ${config.schemaOut}`);
if (source.kind === "introspect") {
  if (config.schemaOut) {
    await writeFile(config.schemaOut, base.endsWith("\n") ? base : `${base}\n`);
    console.log(`Introspected schema from Neo4j (saved to ${config.schemaOut})`);
  } else {
    console.log("Introspected schema from Neo4j");
  }
}
// A graph we introspect is not one we built, so seeding and the counts refresh are off; say so if they were set.
if (config.introspect && (process.env.SEED !== undefined || process.env.REFRESH_COUNTS !== undefined)) {
  console.log("SEED/REFRESH_COUNTS are ignored while introspecting");
}
// READ_ONLY=true: no create, update or delete mutations are generated, for any node type
const baseTypeDefs = [base, ...(await Promise.all(config.schemaExtraPaths.map((p) => readFile(p, "utf8"))))].join("\n");
const typeDefs = config.readOnly ? addReadOnly(baseTypeDefs) : baseTypeDefs;
if (config.readOnly) console.log("Read-only: no mutations are generated");
const neo4jGraphQL = new Neo4jGraphQL({
  typeDefs,
  driver,
  // With AUTH_* set, tokens are verified against the JWKS before @authentication/@authorization rules run
  features: config.auth
    ? { authorization: { key: { url: config.auth.jwksUrl }, verifyOptions: { issuer: config.auth.issuer, audience: config.auth.audience } } }
    : undefined,
});
// FEDERATION=true serves a federation subgraph; the typeDefs then need `extend schema @link(...federation/v2.0...)`
const schema = config.federation ? await neo4jGraphQL.getSubgraphSchema() : await neo4jGraphQL.getSchema();
if (config.federation) console.log("Serving as a federation subgraph");
if (config.auth) console.log(`JWT verification on (issuer ${config.auth.issuer})`);

// Create a Yoga instance with the neo4j schema and per-request Neo4j options
const yoga = createYoga({
  schema,
  plugins: config.refreshCounts ? [useRefreshCounts(() => refreshCounts(driver, config.neo4jDatabase))] : [],
  // Comma-separated origins, or * for any
  cors: { origin: config.corsOrigin.split(",").map((o) => o.trim()), credentials: config.corsOrigin !== "*" },
  context: ({ request }) => ({
    executionContext: driver,
    token: request.headers.get("authorization") ?? undefined,
    sessionConfig: {
      database: config.neo4jDatabase, // Set the database
    },
    cypherQueryOptions: {
      // false (default) lets the database choose its Cypher version; true prefixes queries with the library's version
      addVersionPrefix: config.neo4jAddCypherVersionPrefix,
    },
  }),
});

const server = createServer(yoga);
server.listen(config.port, () => {
  console.log(`GraphQL ready at http://localhost:${config.port}${yoga.graphqlEndpoint}`);
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    server.close();
    void driver.close().finally(() => process.exit(0));
  });
}
