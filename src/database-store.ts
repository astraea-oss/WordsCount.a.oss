import { isDatabaseSchema, parseDatabaseJson } from "./database.ts";
import type { DatabaseSchema } from "./database.ts";

export interface TextFileAdapter {
  exists(path: string): Promise<boolean>;
  read(path: string): Promise<string>;
  write(path: string, data: string): Promise<void>;
}

export interface DatabaseStore {
  exists(): Promise<boolean>;
  load(): Promise<DatabaseSchema>;
  save(database: DatabaseSchema): Promise<void>;
  initialize(): Promise<void>;
  importJson(text: string): DatabaseSchema;
}

export class VaultDatabaseStore implements DatabaseStore {
  private readonly adapter: TextFileAdapter;
  private readonly path: string;

  constructor(adapter: TextFileAdapter, path: string) {
    this.adapter = adapter;
    this.path = path;
  }

  async exists(): Promise<boolean> {
    return this.adapter.exists(this.path);
  }

  async load(): Promise<DatabaseSchema> {
    if (!(await this.exists())) {
      return {};
    }

    return parseDatabaseJson(await this.adapter.read(this.path));
  }

  async save(database: DatabaseSchema): Promise<void> {
    if (!isDatabaseSchema(database)) {
      throw new Error("Invalid WordsCount database schema");
    }

    await this.adapter.write(this.path, JSON.stringify(database, null, 2));
  }

  async initialize(): Promise<void> {
    if (await this.exists()) return;
    await this.save({});
  }

  importJson(text: string): DatabaseSchema {
    return parseDatabaseJson(text);
  }
}

export class InMemoryDatabaseStore implements DatabaseStore {
  private database: DatabaseSchema = {};

  constructor(initialDatabase?: DatabaseSchema) {
    if (initialDatabase !== undefined) {
      if (!isDatabaseSchema(initialDatabase)) {
        throw new Error("Invalid WordsCount database schema");
      }
      this.database = initialDatabase;
    }
  }
  async exists(): Promise<boolean> {
    return true;
  }

  async load(): Promise<DatabaseSchema> {
    return structuredClone(this.database);
  }

  async save(database: DatabaseSchema): Promise<void> {
    if (!isDatabaseSchema(database)) {
      throw new Error("Invalid WordsCount database schema");
    }

    this.database = structuredClone(database);
  }

  async initialize(): Promise<void> {
    if (Object.keys(this.database).length > 0) return;
    this.database = {};
  }

  importJson(text: string): DatabaseSchema {
    return parseDatabaseJson(text);
  }
}
