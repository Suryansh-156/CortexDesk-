const crypto = require("crypto");
const fs = require("fs");
const http = require("http");
const path = require("path");
const sqlite3 = require("sqlite3").verbose();

const PORT = Number(process.env.PORT || 3000);
const PUBLIC_DIR = __dirname;
const SESSION_COOKIE = "cortexdesk_session";
const DB_DIR = path.join(__dirname, "database");
const DB_PATH = path.join(DB_DIR, "cortexdesk.db");
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-1.5-flash-latest";

fs.mkdirSync(DB_DIR, { recursive: true });

const db = new sqlite3.Database(DB_PATH, (err) => {
    if (err) {
        console.error("SQLite connection failed:", err.message);
        return;
    }
    console.log(`Connected to SQLite database at ${DB_PATH}`);
});

const organizations = {
    hindalco: {
        id: "hindalco",
        name: "Hindalco",
    },
};

const sessions = new Map();

const mimeTypes = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".svg": "image/svg+xml",
    ".ico": "image/x-icon",
};

function setCorsHeaders(req, res) {
    const origin = req.headers.origin;
    const allowedOrigins = new Set([
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:5500",
        "http://127.0.0.1:5500",
    ]);

    if (allowedOrigins.has(origin)) {
        res.setHeader("Access-Control-Allow-Origin", origin);
        res.setHeader("Access-Control-Allow-Credentials", "true");
        res.setHeader("Vary", "Origin");
    }

    res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
}

function run(sql, params = []) {
    return new Promise((resolve, reject) => {
        db.run(sql, params, function onRun(err) {
            if (err) reject(err);
            else resolve(this);
        });
    });
}

function get(sql, params = []) {
    return new Promise((resolve, reject) => {
        db.get(sql, params, (err, row) => (err ? reject(err) : resolve(row)));
    });
}

function all(sql, params = []) {
    return new Promise((resolve, reject) => {
        db.all(sql, params, (err, rows) => (err ? reject(err) : resolve(rows)));
    });
}

async function initializeDatabase() {
    await normalizeLegacySchema();

    await run(`
        CREATE TABLE IF NOT EXISTS users (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            email TEXT NOT NULL UNIQUE,
            password TEXT NOT NULL,
            role TEXT NOT NULL,
            organization TEXT NOT NULL DEFAULT 'hindalco',
            createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
    `);

    await run(`
        CREATE TABLE IF NOT EXISTS assets (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            type TEXT NOT NULL DEFAULT 'General',
            owner TEXT NOT NULL DEFAULT 'Unassigned',
            status TEXT NOT NULL DEFAULT 'Active',
            location TEXT NOT NULL DEFAULT 'Renukoot Plant',
            updatedBy TEXT,
            createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updatedAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
    `);

    await run(`
        CREATE TABLE IF NOT EXISTS tickets (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            priority TEXT NOT NULL DEFAULT 'P2',
            status TEXT NOT NULL DEFAULT 'Open',
            owner TEXT NOT NULL DEFAULT 'Service Desk',
            assetId TEXT,
            resolvedBy TEXT,
            createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            resolvedAt TEXT,
            FOREIGN KEY (assetId) REFERENCES assets(id)
        )
    `);

    await seedDatabase();
}

async function tableExists(tableName) {
    const row = await get("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?", [tableName]);
    return Boolean(row);
}

async function tableColumns(tableName) {
    return all(`PRAGMA table_info(${tableName})`);
}

async function normalizeLegacySchema() {
    if (await tableExists("users")) {
        const columns = await tableColumns("users");
        const idColumn = columns.find((column) => column.name === "id");
        const hasOrganization = columns.some((column) => column.name === "organization");
        if (idColumn?.type?.toUpperCase().includes("INT") || !hasOrganization) {
            await run("ALTER TABLE users RENAME TO users_legacy");
            await run(`
                CREATE TABLE users (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    email TEXT NOT NULL UNIQUE,
                    password TEXT NOT NULL,
                    role TEXT NOT NULL,
                    organization TEXT NOT NULL DEFAULT 'hindalco',
                    createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                )
            `);
            await run(`
                INSERT OR IGNORE INTO users (id, name, email, password, role, organization)
                SELECT CAST(id AS TEXT), name, email, password, role, 'hindalco'
                FROM users_legacy
            `);
            await run("DROP TABLE users_legacy");
        }
    }

    if (await tableExists("assets")) {
        const columns = await tableColumns("assets");
        const hasLegacyAssetId = columns.some((column) => column.name === "assetId");
        const hasLocation = columns.some((column) => column.name === "location");
        if (hasLegacyAssetId || !hasLocation) {
            await run("ALTER TABLE assets RENAME TO assets_legacy");
            await run(`
                CREATE TABLE assets (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    type TEXT NOT NULL DEFAULT 'General',
                    owner TEXT NOT NULL DEFAULT 'Unassigned',
                    status TEXT NOT NULL DEFAULT 'Active',
                    location TEXT NOT NULL DEFAULT 'Renukoot Plant',
                    updatedBy TEXT,
                    createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    updatedAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                )
            `);
            await run(`
                INSERT OR IGNORE INTO assets (id, name, type, owner, status, location)
                SELECT COALESCE(assetId, 'AST-' || id), name, COALESCE(type, 'General'), COALESCE(owner, 'Unassigned'), COALESCE(status, 'Active'), 'Renukoot Plant'
                FROM assets_legacy
            `);
            await run("DROP TABLE assets_legacy");
        }
    }

    if (await tableExists("tickets")) {
        const columns = await tableColumns("tickets");
        const hasLegacyTicketId = columns.some((column) => column.name === "ticketId");
        const hasOwner = columns.some((column) => column.name === "owner");
        if (hasLegacyTicketId || !hasOwner) {
            await run("ALTER TABLE tickets RENAME TO tickets_legacy");
            await run(`
                CREATE TABLE tickets (
                    id TEXT PRIMARY KEY,
                    title TEXT NOT NULL,
                    priority TEXT NOT NULL DEFAULT 'P2',
                    status TEXT NOT NULL DEFAULT 'Open',
                    owner TEXT NOT NULL DEFAULT 'Service Desk',
                    assetId TEXT,
                    resolvedBy TEXT,
                    createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    resolvedAt TEXT
                )
            `);
            await run(`
                INSERT OR IGNORE INTO tickets (id, title, priority, status, owner, assetId)
                SELECT COALESCE(ticketId, 'TCK-' || id), title, COALESCE(priority, 'P2'), COALESCE(status, 'Open'), 'Service Desk', NULL
                FROM tickets_legacy
            `);
            await run("DROP TABLE tickets_legacy");
        }
    }
}

async function seedDatabase() {
    const seedUsers = [
        ["usr_admin", "Suryansh Tripathi", "suryansh@cortexdesk.ai", "Suryansh123", "Admin", "hindalco"],
        ["usr_employee", "Aman", "aman@cortexdesk.ai", "Aman123", "Employee", "hindalco"],
    ];

    for (const user of seedUsers) {
        await run(
            `INSERT OR IGNORE INTO users (id, name, email, password, role, organization)
             VALUES (?, ?, ?, ?, ?, ?)`,
            user
        );
    }

    const seedAssets = [
        ["AST-2081", "Plant VPN Gateway Cluster", "Network", "Network Ops", "Needs review", "Renukoot Plant"],
        ["AST-1120", "Engineering MacBook Pro", "Laptop", "Process Engineering", "Provisioning", "Mumbai Office"],
        ["AST-3314", "Plant Endpoint Policy Group", "Security", "Security IT", "Policy drift", "Cloud"],
        ["AST-4402", "HP LaserJet M608", "Printer", "Finance Floor", "Degraded", "Hindalco HQ Floor 8"],
    ];

    for (const asset of seedAssets) {
        await run(
            `INSERT OR IGNORE INTO assets (id, name, type, owner, status, location)
             VALUES (?, ?, ?, ?, ?, ?)`,
            asset
        );
    }

    const seedTickets = [
        ["TCK-1042", "Smelter floor VPN access degraded", "P1", "Investigating", "Network Ops", "AST-2081"],
        ["TCK-1043", "New engineer laptop onboarding", "P3", "Assigned", "Service Desk", "AST-1120"],
        ["TCK-1044", "Endpoint policy drift on plant systems", "P2", "AI suggested fix", "Security IT", "AST-3314"],
        ["TCK-1045", "Finance printer queue failure", "P2", "Open", "Workplace IT", "AST-4402"],
    ];

    for (const ticket of seedTickets) {
        await run(
            `INSERT OR IGNORE INTO tickets (id, title, priority, status, owner, assetId)
             VALUES (?, ?, ?, ?, ?, ?)`,
            ticket
        );
    }
}

function sendJson(res, status, payload, headers = {}) {
    setCorsHeaders({ headers: {} }, res);
    res.writeHead(status, {
        "Content-Type": "application/json; charset=utf-8",
        ...headers,
    });
    res.end(JSON.stringify(payload));
}

function parseCookies(req) {
    return Object.fromEntries(
        (req.headers.cookie || "")
            .split(";")
            .filter(Boolean)
            .map((cookie) => {
                const [key, ...value] = cookie.trim().split("=");
                return [key, decodeURIComponent(value.join("="))];
            })
    );
}

function readBody(req) {
    return new Promise((resolve, reject) => {
        let body = "";
        req.on("data", (chunk) => {
            body += chunk;
            if (body.length > 1_000_000) {
                req.destroy();
                reject(new Error("Request body too large"));
            }
        });
        req.on("end", () => {
            try {
                resolve(body ? JSON.parse(body) : {});
            } catch {
                reject(new Error("Invalid JSON"));
            }
        });
        req.on("error", reject);
    });
}

function publicUser(user) {
    return {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        organization: user.organization,
    };
}

async function getCurrentUser(req) {
    const token = parseCookies(req)[SESSION_COOKIE];
    if (!token) return null;
    const userId = sessions.get(token);
    if (!userId) return null;
    return get("SELECT * FROM users WHERE id = ?", [userId]);
}

function createId(prefix) {
    return `${prefix}-${Date.now().toString(36).toUpperCase()}${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
}

function buildDashboardStats(tickets, assets) {
    const openTickets = tickets.filter((ticket) => ticket.status !== "Resolved").length;
    const resolvedTickets = tickets.length - openTickets;
    const maintenanceAssets = assets.filter((asset) => ["Maintenance", "Needs review", "Degraded", "Policy drift"].includes(asset.status)).length;
    const availableAssets = assets.filter((asset) => ["Active", "Online", "Available"].includes(asset.status)).length;
    const slaPercent = tickets.length ? Math.round((resolvedTickets / tickets.length) * 100) : 100;

    return {
        companyName: "Hindalco Industries",
        openTickets,
        totalTickets: tickets.length,
        resolvedTickets,
        managedAssets: assets.length,
        maintenanceAssets,
        availableAssets,
        assetsInUse: Math.max(0, assets.length - availableAssets - maintenanceAssets),
        slaHealth: `${slaPercent}%`,
        aiRecommendations: tickets.filter((ticket) => ticket.status.toLowerCase().includes("ai")).length + openTickets,
        networkHealth: Math.max(88, Math.min(99, 99 - openTickets)),
        endpointCompliance: Math.max(86, Math.min(98, 98 - maintenanceAssets)),
        meanResolution: resolvedTickets ? "3.2h" : "Pending",
    };
}

async function loadDashboardPayload(user) {
    const [tickets, assets] = await Promise.all([
        all("SELECT id, title, priority, status, owner, assetId, resolvedBy, createdAt, resolvedAt FROM tickets ORDER BY createdAt DESC, id DESC"),
        all("SELECT id, name, type, owner, status, location, updatedBy, createdAt, updatedAt FROM assets ORDER BY createdAt DESC, id DESC"),
    ]);

    return {
        user: publicUser(user),
        dashboard: buildDashboardStats(tickets, assets),
        tickets,
        assets,
    };
}

function buildChatContext(payload) {
    const tickets = payload.tickets
        .slice(0, 6)
        .map((ticket) => `${ticket.id}: ${ticket.title} (${ticket.priority}, ${ticket.status}, owner: ${ticket.owner})`)
        .join("\n");
    const assets = payload.assets
        .slice(0, 6)
        .map((asset) => `${asset.id}: ${asset.name} (${asset.type}, ${asset.status}, owner: ${asset.owner}, location: ${asset.location})`)
        .join("\n");

    return [
        `User: ${payload.user.name} (${payload.user.role})`,
        `Company: ${payload.dashboard.companyName}`,
        `Open tickets: ${payload.dashboard.openTickets}`,
        `SLA health: ${payload.dashboard.slaHealth}`,
        `Network health: ${payload.dashboard.networkHealth}%`,
        `Endpoint compliance: ${payload.dashboard.endpointCompliance}%`,
        "Tickets:",
        tickets || "No tickets available.",
        "Assets:",
        assets || "No assets available.",
    ].join("\n");
}

function findTicketMentions(message, tickets) {
    const text = message.toLowerCase();
    const ticketIdMatch = text.match(/\b(?:ticket\s*)?(tck-[a-z0-9-]+|\d+)\b/i);
    let matchedById = null;

    if (ticketIdMatch) {
        const searchValue = ticketIdMatch[1].toLowerCase();
        matchedById =
            tickets.find((ticket) => {
                const id = ticket.id.toLowerCase();
                return id === searchValue || id === `tck-${searchValue.replace(/^tck-/, "")}` || id.endsWith(`-${searchValue}`);
            }) || null;
    }

    if (matchedById) return [matchedById];

    if (text.includes("ticket")) {
        return tickets.slice(0, 3);
    }

    return [];
}

function directChatReply(message, payload) {
    const text = message.trim().toLowerCase();

    if (/^(hi|hello|hey|yo|hii|howdy)[!.?\s]*$/.test(text)) {
        return `Hi ${payload.user.name.split(" ")[0]} - I'm here. Ask me about a ticket, an asset, or workspace health.`;
    }

    const ticketMentions = findTicketMentions(message, payload.tickets);
    if (ticketMentions.length) {
        const details = ticketMentions
            .map((ticket) => `${ticket.id} is currently ${ticket.status} (${ticket.priority}) and owned by ${ticket.owner}.`)
            .join(" ");
        return `Here is the ticket status: ${details}`;
    }

    return null;
}

async function askGemini(message, payload) {
    if (!GEMINI_API_KEY) {
        throw new Error("Gemini API key is not configured.");
    }

    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            contents: [
                {
                    role: "user",
                    parts: [
                        {
                            text: [
                                "You are Cortex AI, an IT helpdesk assistant inside CortexDesk AI.",
                                "Answer in a concise, practical support style.",
                                "Use the provided live workspace context when relevant.",
                                "Do not invent ticket IDs, assets, users, or system state not present in context.",
                                "",
                                "Workspace context:",
                                buildChatContext(payload),
                                "",
                                `User message: ${message}`,
                            ].join("\n"),
                        },
                    ],
                },
            ],
            generationConfig: {
                temperature: 0.35,
                maxOutputTokens: 450,
            },
        }),
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw new Error(data.error?.message || "Gemini request failed.");
    }

    const reply = data.candidates?.[0]?.content?.parts
        ?.map((part) => part.text || "")
        .join("")
        .trim();

    if (!reply) {
        throw new Error("Gemini did not return a reply.");
    }

    return reply;
}

function fallbackChatReply(message, payload) {
    const text = message.toLowerCase();
    if (text.includes("ticket") || text.includes("fix") || text.includes("resolve")) {
        return `We currently have ${payload.dashboard.openTickets} open tickets. Start with the highest priority item, confirm the linked asset, and then resolve or update the ticket from the workspace.`;
    }
    if (text.includes("asset")) {
        return `There are ${payload.dashboard.managedAssets} managed assets in the workspace. You can update status, owner, or location from the asset panel and the change will persist in SQLite.`;
    }
    if (text.includes("sla") || text.includes("health") || text.includes("network")) {
        return `Current health looks like this: SLA ${payload.dashboard.slaHealth}, network ${payload.dashboard.networkHealth}%, endpoint compliance ${payload.dashboard.endpointCompliance}%.`;
    }
    return "Ask me about tickets, assets, SLA health, or what to fix next. I can summarize the live Hindalco workspace for you.";
}

function serveStatic(req, res) {
    const requestPath = req.url === "/" ? "/index.html" : req.url.split("?")[0];
    const safePath = path.normalize(decodeURIComponent(requestPath)).replace(/^(\.\.[/\\])+/, "");
    const filePath = path.join(PUBLIC_DIR, safePath);

    if (!filePath.startsWith(PUBLIC_DIR)) {
        res.writeHead(403);
        res.end("Forbidden");
        return;
    }

    fs.readFile(filePath, (error, content) => {
        if (error) {
            res.writeHead(404);
            res.end("Not found");
            return;
        }

        const contentType = mimeTypes[path.extname(filePath).toLowerCase()] || "application/octet-stream";
        res.writeHead(200, { "Content-Type": contentType });
        res.end(content);
    });
}

async function requireUser(req, res) {
    const user = await getCurrentUser(req);
    if (!user) {
        sendJson(res, 401, { error: "Not authenticated." });
        return null;
    }
    return user;
}

async function handleApi(req, res) {
    try {
        if (req.method === "POST" && req.url === "/api/login") {
            const { email, password, organization } = await readBody(req);
            const normalizedEmail = String(email || "").trim().toLowerCase();
            const selectedOrganization = String(organization || "hindalco").toLowerCase();
            const user = await get("SELECT * FROM users WHERE email = ?", [normalizedEmail]);

            if (!organizations[selectedOrganization]) {
                sendJson(res, 400, { error: "Please select a valid organization." });
                return;
            }

            if (!user || user.organization !== selectedOrganization || user.password !== String(password || "")) {
                sendJson(res, 401, { error: "Invalid email or password." });
                return;
            }

            const token = crypto.randomBytes(32).toString("hex");
            sessions.set(token, user.id);
            sendJson(res, 200, { user: publicUser(user), organization: organizations[selectedOrganization] }, {
                "Set-Cookie": `${SESSION_COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=86400`,
            });
            return;
        }

        if (req.method === "GET" && req.url === "/api/me") {
            const user = await getCurrentUser(req);
            sendJson(res, user ? 200 : 401, user ? { user: publicUser(user) } : { error: "Not authenticated." });
            return;
        }

        if (req.method === "GET" && req.url === "/api/dashboard") {
            const user = await requireUser(req, res);
            if (!user) return;
            sendJson(res, 200, await loadDashboardPayload(user));
            return;
        }

        if (req.method === "POST" && req.url === "/api/chat") {
            const user = await requireUser(req, res);
            if (!user) return;
            const { message } = await readBody(req);
            const text = String(message || "").trim();
            if (!text) {
                sendJson(res, 400, { error: "Message is required." });
                return;
            }
            if (text.length > 2000) {
                sendJson(res, 400, { error: "Message is too long." });
                return;
            }
            const payload = await loadDashboardPayload(user);
            const directReply = directChatReply(text, payload);
            if (directReply) {
                sendJson(res, 200, { reply: directReply });
                return;
            }
            let reply;
            try {
                reply = await askGemini(text, payload);
            } catch (error) {
                console.error("Gemini chat failed:", error.message);
                reply = fallbackChatReply(text, payload);
            }
            sendJson(res, 200, { reply });
            return;
        }

        if (req.method === "POST" && req.url === "/api/assets") {
            const user = await requireUser(req, res);
            if (!user) return;
            const body = await readBody(req);
            const asset = {
                id: String(body.id || createId("AST")).slice(0, 40),
                name: String(body.name || "").trim().slice(0, 120),
                type: String(body.type || "General").trim().slice(0, 80),
                owner: String(body.owner || "Unassigned").trim().slice(0, 80),
                status: String(body.status || "Active").trim().slice(0, 80),
                location: String(body.location || "Renukoot Plant").trim().slice(0, 120),
            };

            if (!asset.name) {
                sendJson(res, 400, { error: "Asset name is required." });
                return;
            }

            await run(
                `INSERT INTO assets (id, name, type, owner, status, location, updatedBy)
                 VALUES (?, ?, ?, ?, ?, ?, ?)`,
                [asset.id, asset.name, asset.type, asset.owner, asset.status, asset.location, user.name]
            );
            sendJson(res, 201, { asset: await get("SELECT * FROM assets WHERE id = ?", [asset.id]), ...(await loadDashboardPayload(user)) });
            return;
        }

        if (req.method === "POST" && req.url === "/api/assets/update") {
            const user = await requireUser(req, res);
            if (!user) return;
            const { assetId, status, owner, location, name, type } = await readBody(req);
            const asset = await get("SELECT * FROM assets WHERE id = ?", [assetId]);
            if (!asset) {
                sendJson(res, 404, { error: "Asset not found." });
                return;
            }

            await run(
                `UPDATE assets
                 SET name = ?, type = ?, status = ?, owner = ?, location = ?, updatedBy = ?, updatedAt = CURRENT_TIMESTAMP
                 WHERE id = ?`,
                [
                    name ? String(name).slice(0, 120) : asset.name,
                    type ? String(type).slice(0, 80) : asset.type,
                    status ? String(status).slice(0, 80) : asset.status,
                    owner ? String(owner).slice(0, 80) : asset.owner,
                    location ? String(location).slice(0, 120) : asset.location,
                    user.name,
                    assetId,
                ]
            );

            sendJson(res, 200, { asset: await get("SELECT * FROM assets WHERE id = ?", [assetId]), ...(await loadDashboardPayload(user)) });
            return;
        }

        if (req.method === "POST" && req.url === "/api/tickets") {
            const user = await requireUser(req, res);
            if (!user) return;
            const body = await readBody(req);
            const ticket = {
                id: String(body.id || createId("TCK")).slice(0, 40),
                title: String(body.title || "").trim().slice(0, 160),
                priority: String(body.priority || "P2").trim().slice(0, 20),
                status: String(body.status || "Open").trim().slice(0, 80),
                owner: String(body.owner || "Service Desk").trim().slice(0, 80),
                assetId: body.assetId ? String(body.assetId).trim().slice(0, 40) : null,
            };

            if (!ticket.title) {
                sendJson(res, 400, { error: "Ticket title is required." });
                return;
            }

            await run(
                `INSERT INTO tickets (id, title, priority, status, owner, assetId)
                 VALUES (?, ?, ?, ?, ?, ?)`,
                [ticket.id, ticket.title, ticket.priority, ticket.status, ticket.owner, ticket.assetId]
            );
            sendJson(res, 201, { ticket: await get("SELECT * FROM tickets WHERE id = ?", [ticket.id]), ...(await loadDashboardPayload(user)) });
            return;
        }

        if (req.method === "POST" && req.url === "/api/tickets/resolve") {
            const user = await requireUser(req, res);
            if (!user) return;
            const { ticketId } = await readBody(req);
            const ticket = await get("SELECT * FROM tickets WHERE id = ?", [ticketId]);
            if (!ticket) {
                sendJson(res, 404, { error: "Ticket not found." });
                return;
            }

            await run(
                "UPDATE tickets SET status = 'Resolved', resolvedBy = ?, resolvedAt = CURRENT_TIMESTAMP WHERE id = ?",
                [user.name, ticketId]
            );
            sendJson(res, 200, { ticket: await get("SELECT * FROM tickets WHERE id = ?", [ticketId]), ...(await loadDashboardPayload(user)) });
            return;
        }

        if (req.method === "POST" && req.url === "/api/tickets/delete") {
            const user = await requireUser(req, res);
            if (!user) return;
            const { ticketId } = await readBody(req);
            const ticket = await get("SELECT * FROM tickets WHERE id = ?", [ticketId]);
            if (!ticket) {
                sendJson(res, 404, { error: "Ticket not found." });
                return;
            }

            await run("DELETE FROM tickets WHERE id = ?", [ticketId]);
            sendJson(res, 200, { ok: true, deletedTicketId: ticketId, ...(await loadDashboardPayload(user)) });
            return;
        }

        if (req.method === "POST" && req.url === "/api/logout") {
            const token = parseCookies(req)[SESSION_COOKIE];
            if (token) sessions.delete(token);
            sendJson(res, 200, { ok: true }, {
                "Set-Cookie": `${SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`,
            });
            return;
        }

        sendJson(res, 404, { error: "API route not found." });
    } catch (error) {
        sendJson(res, 500, { error: error.message || "Server error." });
    }
}

const server = http.createServer((req, res) => {
    setCorsHeaders(req, res);

    if (req.method === "OPTIONS") {
        res.writeHead(204);
        res.end();
        return;
    }

    if (req.url.startsWith("/api/")) {
        handleApi(req, res);
        return;
    }

    serveStatic(req, res);
});

initializeDatabase()
    .then(() => {
        server.listen(PORT, () => {
            console.log(`CortexDesk AI running at http://localhost:${PORT}`);
        });
    })
    .catch((error) => {
        console.error("Database initialization failed:", error);
        process.exit(1);
    });
