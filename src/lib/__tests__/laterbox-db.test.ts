import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { IDBDatabase, IDBFactory } from "fake-indexeddb";
import { getSeedInboxLinks } from "../inbox-utils.ts";

const fallbackKey = "laterbox_web_v1_fallback";
type LaterboxDb = typeof import("../laterbox-db.ts");

let pageNumber = 0;

async function loadPage(): Promise<LaterboxDb> {
  return import(`../laterbox-db.ts?page=${++pageNumber}`);
}

function installBrowser(t: TestContext, indexedDB = new IDBFactory()) {
  const storage = new Map<string, string>();
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      indexedDB,
      localStorage: {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => storage.set(key, value),
        removeItem: (key: string) => storage.delete(key),
      },
    },
  });
  t.after(() => Reflect.deleteProperty(globalThis, "window"));
  return storage;
}

test("aborted writes overlay existing IndexedDB data and replay updates and deletes after reload", async (t) => {
  const storage = installBrowser(t);
  const page = await loadPage();
  const { links, collections } = await page.loadInboxState();
  const [removed, updated, preserved] = links;
  const edited = { ...updated, title: "Edited during an outage" };
  const added = { ...preserved, id: "new-link" };
  const transaction = IDBDatabase.prototype.transaction;
  const abortWrites = t.mock.method(IDBDatabase.prototype, "transaction", function (
    this: IDBDatabase,
    ...args: Parameters<IDBDatabase["transaction"]>
  ) {
    const tx = transaction.apply(this, args);
    if (args[1] === "readwrite") queueMicrotask(() => tx.abort());
    return tx;
  });

  await Promise.all([
    page.bulkUpsertInboxLinks([edited, added]),
    page.deleteInboxLinks([removed.id]),
    page.setPref("inboxViewMode", "compact"),
  ]);
  assert.equal(storage.has(fallbackKey), true);
  const before = await page.loadInboxState();
  assert.deepEqual(new Set(before.links.map((link) => link.id)),
    new Set([...links.slice(1).map((link) => link.id), added.id]));
  assert.equal(before.links.find((link) => link.id === edited.id)?.title, edited.title);
  assert.deepEqual(new Map(before.collections.map((row) => [row.id, row])),
    new Map(collections.map((row) => [row.id, row])));
  assert.equal(before.viewMode, "compact");

  abortWrites.mock.restore();
  const reloaded = await loadPage();
  const after = await reloaded.loadInboxState();
  assert.deepEqual(new Map(after.links.map((link) => [link.id, link])),
    new Map(before.links.map((link) => [link.id, link])));
  assert.deepEqual(after.collections, before.collections);
  assert.equal(after.viewMode, "compact");
  assert.equal(storage.has(fallbackKey), false);
  assert.deepEqual((await (await loadPage()).loadInboxState()).links, after.links);
});

test("data from the legacy localStorage fallback migrates on a successful open", async (t) => {
  const storage = installBrowser(t);
  const links = [{ ...getSeedInboxLinks()[0], id: "legacy-link" }];
  storage.set(fallbackKey, JSON.stringify({
    links,
    prefs: { seededV1: true, inboxViewMode: "compact" },
  }));
  const page = await loadPage();
  assert.deepEqual(await page.loadInboxState(), { links, collections: [], viewMode: "compact" });
  assert.equal(storage.has(fallbackKey), false);
});

test("a blocked open falls back immediately and closes a late connection", { timeout: 500 }, async (t) => {
  const indexedDB = new IDBFactory();
  const storage = installBrowser(t, indexedDB);
  const fakeRequest = {
    onblocked: () => {},
    onsuccess: () => {},
    result: { close: t.mock.fn() },
  };
  const blockOpen = t.mock.method(indexedDB, "open", () => {
    queueMicrotask(() => fakeRequest.onblocked());
    return fakeRequest;
  });

  const page = await loadPage();
  const link = { ...getSeedInboxLinks()[0], id: "saved-while-blocked" };
  await page.upsertInboxLink(link);
  assert.equal(storage.has(fallbackKey), true);
  fakeRequest.onsuccess();
  assert.equal(fakeRequest.result.close.mock.callCount(), 1);

  blockOpen.mock.restore();
  assert.deepEqual((await page.loadInboxState()).links, [link]);
  assert.equal(storage.has(fallbackKey), false);
});
