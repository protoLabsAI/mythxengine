/**
 * The race behind #818, runnable on either driver: inside a transaction on
 * connection A, read a row, let connection B try to write it, then write it
 * from A. With an IMMEDIATE transaction A holds the write lock, so B fails
 * busy and A commits; with a DEFERRED one B's write lands and A's commit
 * fails with "database is locked".
 */

import { createDatabase } from "../sqlite/connection.js";

export interface RaceOutcome {
  transaction: "committed" | string;
  otherWriter: "wrote" | string;
  finalValue: string;
}

export function raceInsideTransaction(path: string): RaceOutcome {
  const a = createDatabase(path);
  a.exec("PRAGMA journal_mode = WAL");
  a.exec("CREATE TABLE t (id TEXT PRIMARY KEY, v TEXT)");
  a.prepare("INSERT INTO t VALUES ('x', 'initial')").run();
  const b = createDatabase(path);
  b.exec("PRAGMA busy_timeout = 100");

  let otherWriter = "wrote";
  let transaction = "committed";
  try {
    a.transaction(() => {
      a.prepare("SELECT v FROM t WHERE id = 'x'").get();
      try {
        b.prepare("UPDATE t SET v = 'from-other-writer' WHERE id = 'x'").run();
      } catch (err) {
        otherWriter = String(err);
      }
      a.prepare("UPDATE t SET v = 'from-transaction' WHERE id = 'x'").run();
    })();
  } catch (err) {
    transaction = String(err);
  }
  const { v } = a.prepare("SELECT v FROM t WHERE id = 'x'").get() as { v: string };
  a.close();
  b.close();
  return { transaction, otherWriter, finalValue: v };
}
