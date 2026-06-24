const fs = require("fs");
const path = require("path");
const sqlite3 = require("sqlite3").verbose();

const dbDir = path.join(__dirname, "database");
const dbPath = path.join(dbDir, "cortexdesk.db");

fs.mkdirSync(dbDir, { recursive: true });

const db = new sqlite3.Database(dbPath);

db.serialize(() => {
    db.run(`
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

    db.run(`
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

    db.run(`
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

    db.run(
        `INSERT OR IGNORE INTO users (id, name, email, password, role, organization)
         VALUES (?, ?, ?, ?, ?, ?)`,
        ["usr_admin", "Suryansh Tripathi", "suryansh@cortexdesk.ai", "Suryansh123", "Admin", "hindalco"]
    );

    db.run(
        `INSERT OR IGNORE INTO users (id, name, email, password, role, organization)
         VALUES (?, ?, ?, ?, ?, ?)`,
        ["usr_employee", "Aman", "aman@cortexdesk.ai", "Aman123", "Employee", "hindalco"]
    );

    db.run(
        `INSERT OR IGNORE INTO assets (id, name, type, owner, status, location)
         VALUES (?, ?, ?, ?, ?, ?)`,
        ["AST-2081", "Plant VPN Gateway Cluster", "Network", "Network Ops", "Needs review", "Renukoot Plant"]
    );

    db.run(
        `INSERT OR IGNORE INTO tickets (id, title, priority, status, owner, assetId)
         VALUES (?, ?, ?, ?, ?, ?)`,
        ["TCK-1042", "Smelter floor VPN access degraded", "P1", "Investigating", "Network Ops", "AST-2081"]
    );
});

db.close((err) => {
    if (err) {
        console.error(err.message);
        process.exit(1);
    }
    console.log(`Database ready at ${dbPath}`);
});
