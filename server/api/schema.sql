-- AYB server: bedrijven, logins, ploegen, klantlinks en gebeurtenissen.
-- De gegevens van de vakman zelf (klanten, offertes, facturen) staan als één geheel in KV (STATE).
CREATE TABLE IF NOT EXISTS companies (id TEXT PRIMARY KEY, code TEXT UNIQUE NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS users (email TEXT PRIMARY KEY, company TEXT NOT NULL, name TEXT, pass TEXT NOT NULL, salt TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS crews (company TEXT NOT NULL, id TEXT NOT NULL, pin TEXT NOT NULL, salt TEXT NOT NULL, PRIMARY KEY (company, id));
CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, company TEXT NOT NULL, role TEXT NOT NULL, crew TEXT, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS links (token TEXT PRIMARY KEY, company TEXT NOT NULL, customer TEXT NOT NULL, created INTEGER NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS links_customer ON links (company, customer);
CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY AUTOINCREMENT, company TEXT NOT NULL, body TEXT NOT NULL, source TEXT NOT NULL, at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS events_company ON events (company, id);
CREATE TABLE IF NOT EXISTS attempts (key TEXT NOT NULL, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS outbox (id INTEGER PRIMARY KEY AUTOINCREMENT, company TEXT NOT NULL, kind TEXT NOT NULL, to_addr TEXT NOT NULL, subject TEXT, body TEXT NOT NULL, status TEXT NOT NULL, at INTEGER NOT NULL);
