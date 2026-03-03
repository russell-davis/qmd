/**
 * db.ts - Cross-runtime SQLite compatibility layer
 *
 * Provides a unified Database export that works under both Bun (bun:sqlite)
 * and Node.js (better-sqlite3). The APIs are nearly identical — the main
 * difference is the import path.
 */

import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { platform } from "node:process";

export const isBun = typeof globalThis.Bun !== "undefined";

let _Database: any;
let _sqliteVecLoad: (db: any) => void;

// sqlite-vec's getLoadablePath() compares process.platform ("win32") against
// "windows" in its supportedPlatforms list, so it always throws on Windows.
// Resolve the DLL path directly instead.
function resolveWindowsSqliteVecPath(): string {
  const req = createRequire(import.meta.url);
  // sqlite-vec-windows-x64 has no index.cjs and doesn't export ./package.json,
  // so we can't resolve it directly. Instead resolve sqlite-vec (which does
  // have index.cjs), step up to node_modules, then navigate to the sibling.
  const sqliteVecMain = req.resolve("sqlite-vec");
  const nodeModulesDir = dirname(dirname(sqliteVecMain));
  return join(nodeModulesDir, "sqlite-vec-windows-x64", "vec0.dll");
}

if (isBun) {
  // Dynamic string prevents tsc from resolving bun:sqlite on Node.js builds
  const bunSqlite = "bun:" + "sqlite";
  _Database = (await import(/* @vite-ignore */ bunSqlite)).Database;
  if (platform === "win32") {
    const vecPath = resolveWindowsSqliteVecPath();
    _sqliteVecLoad = (db: any) => db.loadExtension(vecPath);
  } else {
    const { getLoadablePath } = await import("sqlite-vec");
    _sqliteVecLoad = (db: any) => db.loadExtension(getLoadablePath());
  }
} else {
  _Database = (await import("better-sqlite3")).default;
  if (platform === "win32") {
    const vecPath = resolveWindowsSqliteVecPath();
    _sqliteVecLoad = (db: any) => db.loadExtension(vecPath);
  } else {
    const sqliteVec = await import("sqlite-vec");
    _sqliteVecLoad = (db: any) => sqliteVec.load(db);
  }
}

/**
 * Open a SQLite database. Works with both bun:sqlite and better-sqlite3.
 */
export function openDatabase(path: string): Database {
  return new _Database(path) as Database;
}

/**
 * Common subset of the Database interface used throughout QMD.
 */
export interface Database {
  exec(sql: string): void;
  prepare(sql: string): Statement;
  loadExtension(path: string): void;
  close(): void;
}

export interface Statement {
  run(...params: any[]): { changes: number; lastInsertRowid: number | bigint };
  get(...params: any[]): any;
  all(...params: any[]): any[];
}

/**
 * Load the sqlite-vec extension into a database.
 */
export function loadSqliteVec(db: Database): void {
  _sqliteVecLoad(db);
}
