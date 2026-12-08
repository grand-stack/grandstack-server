// Copyright (c) "Neo4j"
// Neo4j Sweden AB [http://neo4j.com]
import { toGraphQLTypeDefs } from "@neo4j/introspector";
import neo4j from "neo4j-driver";
import type { Driver } from "neo4j-driver";

/** Where the schema comes from on a start. */
export type SchemaSource =
  | { kind: "file" } // read SCHEMA_PATH
  | { kind: "saved" } // reuse a previously saved introspected schema
  | { kind: "introspect" }; // generate it from the live graph

/**
 * Decides where the schema comes from. A graph we did not build is described by introspection rather
 * than by a seed, so when introspecting we reuse a saved schema (when there is one and it was not
 * forced) instead of paying for a fresh introspection on every start.
 */
export function decideSchemaSource(opts: { introspect: boolean; savedExists: boolean; force: boolean }): SchemaSource {
  if (!opts.introspect) return { kind: "file" };
  if (opts.savedExists && !opts.force) return { kind: "saved" };
  return { kind: "introspect" };
}

/**
 * Generates GraphQL type definitions from the live graph with @neo4j/introspector, using a read-only
 * session on the configured database. The result is a starting point: properties with mixed types are
 * dropped and the schema has no descriptions, so it is meant to be reviewed or saved for reuse.
 */
export async function introspectSchema(driver: Driver, database: string): Promise<string> {
  const sessionFactory = () => driver.session({ database, defaultAccessMode: neo4j.session.READ });
  return toGraphQLTypeDefs(sessionFactory);
}
