// Copyright (c) "Neo4j"
// Neo4j Sweden AB [http://neo4j.com]
import { describe, expect, it } from "vitest";
import { decideSchemaSource } from "../src/introspect.js";

describe("decideSchemaSource", () => {
  it("reads the file when not introspecting, regardless of a saved schema or the force flag", () => {
    expect(decideSchemaSource({ introspect: false, savedExists: true, force: true })).toEqual({ kind: "file" });
  });
  it("reuses a saved schema when introspecting and it exists and was not forced", () => {
    expect(decideSchemaSource({ introspect: true, savedExists: true, force: false })).toEqual({ kind: "saved" });
  });
  it("introspects when nothing is saved yet", () => {
    expect(decideSchemaSource({ introspect: true, savedExists: false, force: false })).toEqual({ kind: "introspect" });
  });
  it("re-introspects and overwrites when forced, even if a saved schema exists", () => {
    expect(decideSchemaSource({ introspect: true, savedExists: true, force: true })).toEqual({ kind: "introspect" });
  });
});
