-- AYB server: bedrijven, logins, ploegen, klantlinks, gebeurtenissen en de koppeling met het facturatieprogramma.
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
-- Gekoppeld facturatieprogramma (sleutels versleuteld) en wat er al naartoe ging.
CREATE TABLE IF NOT EXISTS books (company TEXT PRIMARY KEY, provider TEXT NOT NULL, data TEXT NOT NULL, since INTEGER NOT NULL, error TEXT);
CREATE TABLE IF NOT EXISTS book_refs (company TEXT NOT NULL, provider TEXT NOT NULL, kind TEXT NOT NULL, local TEXT NOT NULL, ext TEXT NOT NULL, state TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (company, provider, kind, local));
DROP TABLE IF EXISTS outbox;
-- Demo-aanvragen van de website; de oprichter keurt goed in Beheer. company = het demo-account dat daarvoor gemaakt werd.
CREATE TABLE IF NOT EXISTS demo_requests (id INTEGER PRIMARY KEY AUTOINCREMENT, naam TEXT NOT NULL, email TEXT NOT NULL, telefoon TEXT NOT NULL, bedrijf TEXT, vak TEXT, land TEXT, bericht TEXT, ref TEXT, bron TEXT, status TEXT NOT NULL, created INTEGER NOT NULL, decided INTEGER, company TEXT);
-- Abonnement via Mollie (betalen enkel op de website). status: pending, unpaid, trial, active, past_due, canceled.
CREATE TABLE IF NOT EXISTS billing (company TEXT PRIMARY KEY, plan TEXT NOT NULL, period TEXT NOT NULL, country TEXT NOT NULL, vat TEXT, customer TEXT, mandate TEXT, subscription TEXT, status TEXT NOT NULL, ref TEXT, trial_ends INTEGER NOT NULL, next INTEGER, updated INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS billing_sub ON billing (subscription);
-- Betalingen (blijven bewaard voor de boekhouding, ook na het wissen van een account).
CREATE TABLE IF NOT EXISTS billing_payments (id TEXT PRIMARY KEY, company TEXT NOT NULL, amount REAL NOT NULL, status TEXT NOT NULL, kind TEXT NOT NULL, at INTEGER NOT NULL);
