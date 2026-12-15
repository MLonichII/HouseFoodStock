// StockMate API
// Handles /api/* requests and stores everything in the D1 database bound as env.DB.
// Every other path falls through to the static pages (index.html, tool.html, ...).

const LOCATIONS = ["Fridge", "Freezer", "Pantry"];

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

function bad(message) {
  return json({ error: message }, 400);
}

// Trim and cap a text field so bad input can't bloat the database.
function text(value, max = 80) {
  if (value === undefined || value === null) return "";
  return String(value).trim().slice(0, max);
}

function validDate(value) {
  const v = text(value, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
}

function wholeNumber(value, fallback = 1) {
  const n = Math.round(Number(value));
  return Number.isFinite(n) && n >= 0 && n <= 9999 ? n : fallback;
}

function money(value) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 && n <= 100000 ? Math.round(n * 100) / 100 : 0;
}

async function body(request) {
  try {
    return await request.json();
  } catch {
    return {};
  }
}

async function getState(db) {
  const [items, shopping, purchases, totals] = await db.batch([
    db.prepare(
      "SELECT * FROM items ORDER BY CASE WHEN expires IS NULL THEN 1 ELSE 0 END, expires, name COLLATE NOCASE"
    ),
    db.prepare("SELECT * FROM shopping ORDER BY created_at, id"),
    db.prepare("SELECT * FROM purchases ORDER BY bought_on DESC, id DESC LIMIT 100"),
    db.prepare(
      "SELECT buyer, COUNT(*) AS count, ROUND(SUM(price), 2) AS total FROM purchases GROUP BY buyer ORDER BY total DESC"
    ),
  ]);
  return {
    items: items.results,
    shopping: shopping.results,
    purchases: purchases.results,
    totals: totals.results,
  };
}

async function handleApi(request, env, url) {
  const db = env.DB;
  const method = request.method;
  const parts = url.pathname.replace(/^\/api\/?/, "").split("/").filter(Boolean);
  const [resource, rawId, action] = parts;
  const id = rawId ? Number(rawId) : null;
  if (rawId && !Number.isInteger(id)) return bad("Bad id");

  // Everything the page needs in one call
  if (resource === "state" && method === "GET") {
    return json(await getState(db));
  }

  // ---- Stock items ----
  if (resource === "items") {
    if (method === "POST" && !id) {
      const b = await body(request);
      const name = text(b.name);
      if (!name) return bad("Name is required");
      const location = LOCATIONS.includes(b.location) ? b.location : "Pantry";
      await db
        .prepare("INSERT INTO items (name, location, qty, expires, added_by) VALUES (?, ?, ?, ?, ?)")
        .bind(name, location, wholeNumber(b.qty, 1), validDate(b.expires), text(b.added_by, 40))
        .run();
      return json(await getState(db), 201);
    }
    if (method === "PATCH" && id) {
      const b = await body(request);
      const qty = wholeNumber(b.qty, -1);
      if (qty < 0) return bad("Bad quantity");
      await db.prepare("UPDATE items SET qty = ? WHERE id = ?").bind(qty, id).run();
      return json(await getState(db));
    }
    if (method === "DELETE" && id) {
      // Optionally put it straight on the shopping list ("used it up, need more")
      const addToList = url.searchParams.get("restock") === "1";
      const by = text(url.searchParams.get("by"), 40);
      const row = await db.prepare("SELECT name FROM items WHERE id = ?").bind(id).first();
      const stmts = [db.prepare("DELETE FROM items WHERE id = ?").bind(id)];
      if (addToList && row) {
        // Skip if it's already on the list (case-insensitive) so nothing gets bought twice
        stmts.push(
          db
            .prepare(
              "INSERT INTO shopping (name, note, added_by) SELECT ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM shopping WHERE lower(name) = lower(?))"
            )
            .bind(row.name, "ran out", by, row.name)
        );
      }
      await db.batch(stmts);
      return json(await getState(db));
    }
  }

  // ---- Shopping list ----
  if (resource === "shopping") {
    if (method === "POST" && !id) {
      const b = await body(request);
      const name = text(b.name);
      if (!name) return bad("Name is required");
      await db
        .prepare("INSERT INTO shopping (name, note, added_by) VALUES (?, ?, ?)")
        .bind(name, text(b.note), text(b.added_by, 40))
        .run();
      return json(await getState(db), 201);
    }
    if (method === "DELETE" && id) {
      await db.prepare("DELETE FROM shopping WHERE id = ?").bind(id).run();
      return json(await getState(db));
    }
    // Bought it: log who paid, move it into stock, take it off the list
    if (method === "POST" && id && action === "bought") {
      const b = await body(request);
      const buyer = text(b.buyer, 40);
      if (!buyer) return bad("Who bought it?");
      const row = await db.prepare("SELECT name FROM shopping WHERE id = ?").bind(id).first();
      if (!row) return bad("That item is no longer on the list");
      const location = LOCATIONS.includes(b.location) ? b.location : "Pantry";
      await db.batch([
        db
          .prepare("INSERT INTO purchases (item, price, buyer, bought_on) VALUES (?, ?, ?, COALESCE(?, date('now')))")
          .bind(row.name, money(b.price), buyer, validDate(b.bought_on)),
        db
          .prepare("INSERT INTO items (name, location, qty, expires, added_by) VALUES (?, ?, ?, ?, ?)")
          .bind(row.name, location, wholeNumber(b.qty, 1), validDate(b.expires), buyer),
        db.prepare("DELETE FROM shopping WHERE id = ?").bind(id),
      ]);
      return json(await getState(db));
    }
  }

  // ---- Purchases (who bought what) ----
  if (resource === "purchases") {
    if (method === "POST" && !id) {
      const b = await body(request);
      const item = text(b.item);
      const buyer = text(b.buyer, 40);
      if (!item || !buyer) return bad("Item and buyer are required");
      await db
        .prepare("INSERT INTO purchases (item, price, buyer, bought_on) VALUES (?, ?, ?, COALESCE(?, date('now')))")
        .bind(item, money(b.price), buyer, validDate(b.bought_on))
        .run();
      return json(await getState(db), 201);
    }
    if (method === "DELETE" && id) {
      await db.prepare("DELETE FROM purchases WHERE id = ?").bind(id).run();
      return json(await getState(db));
    }
  }

  return json({ error: "Not found" }, 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      try {
        return await handleApi(request, env, url);
      } catch (err) {
        return json({ error: "Something went wrong", detail: String(err && err.message) }, 500);
      }
    }
    return env.ASSETS.fetch(request);
  },
};
