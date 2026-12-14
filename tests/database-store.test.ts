import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  InMemoryDatabaseStore,
  VaultDatabaseStore,
  type TextFileAdapter,
} from "../src/database-store.ts";
import type { DatabaseSchema } from "../src/database.ts";

const validDatabase: DatabaseSchema = {
  "2026-05-23": [
    {
      schemaVersion: 1,
      session: "session-1",
      start: "2026-05-23T10:00:00.000Z",
      type: "count",
      metrics: { wordCount: 120, duration: 300 },
    },
  ],
};

class FakeVaultAdapter implements TextFileAdapter {
  files = new Map<string, string>();

  async exists(path: string): Promise<boolean> {
    return this.files.has(path);
  }

  async read(path: string): Promise<string> {
    const data = this.files.get(path);
    if (data === undefined) throw new Error(`Missing file: ${path}`);
    return data;
  }

  async write(path: string, data: string): Promise<void> {
    this.files.set(path, data);
  }
}

describe("VaultDatabaseStore", () => {
  const path = "/plugin/database.json";

  it("loads an empty database when the file is missing", async () => {
    const store = new VaultDatabaseStore(new FakeVaultAdapter(), path);

    assert.deepEqual(await store.load(), {});
  });

  it("loads and validates the stored database", async () => {
    const adapter = new FakeVaultAdapter();
    adapter.files.set(path, JSON.stringify(validDatabase, null, 2));
    const store = new VaultDatabaseStore(adapter, path);

    assert.deepEqual(await store.load(), validDatabase);
  });

  it("rejects invalid stored JSON", async () => {
    const adapter = new FakeVaultAdapter();
    adapter.files.set(path, '{"nope":true}');
    const store = new VaultDatabaseStore(adapter, path);

    await assert.rejects(() => store.load());
  });

  it("writes validated pretty-printed JSON", async () => {
    const adapter = new FakeVaultAdapter();
    const store = new VaultDatabaseStore(adapter, path);

    await store.save(validDatabase);
    assert.equal(
      adapter.files.get(path),
      JSON.stringify(validDatabase, null, 2)
    );

    adapter.files.set(path, "not-json");
    await assert.rejects(() => store.load());
  });

  it("initializes only a missing database", async () => {
    const adapter = new FakeVaultAdapter();
    const store = new VaultDatabaseStore(adapter, path);

    await store.initialize();
    assert.deepEqual(await store.load(), {});

    adapter.files.set(path, JSON.stringify(validDatabase, null, 2));
    await store.initialize();
    assert.deepEqual(await store.load(), validDatabase);
  });
});

describe("InMemoryDatabaseStore", () => {
  it("persists validated databases", async () => {
    const store = new InMemoryDatabaseStore();

    await store.save(validDatabase);
    assert.deepEqual(await store.load(), validDatabase);
  });

  it("rejects invalid databases", async () => {
    const store = new InMemoryDatabaseStore();

    await assert.rejects(() => store.save({ nope: [] } as DatabaseSchema));
    assert.throws(() => new InMemoryDatabaseStore({ nope: [] } as DatabaseSchema));
  });

  it("imports validated JSON", () => {
    const store = new InMemoryDatabaseStore();

    assert.deepEqual(
      store.importJson(JSON.stringify(validDatabase)),
      validDatabase
    );
    assert.throws(() => store.importJson('{"nope":true}'));
  });
});
