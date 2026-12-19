# Spec Delta

## Purpose

Keep exactly one authoritative definition of the shared Supabase schema and server functions, so that what is reviewed is what is deployed and drift between client repos is caught automatically.

## ADDED Requirements

### Requirement: One repository defines the database
All migrations, edge functions, SQL tests and rollback scripts for the shared Supabase backend SHALL live in the mobile repository's `supabase/` directory. The web repository SHALL NOT contain migration or edge function source.

#### Scenario: Web repo contains a migration
- **WHEN** a commit adds a `.sql` file under `supabase/migrations/` in the web repository
- **THEN** the web CI drift check fails and names the file and the correct location

#### Scenario: Developer looks for the schema in the web repo
- **WHEN** a developer opens `supabase/` in the web repository
- **THEN** a README explains that the schema lives in the mobile repository and how to run it

### Requirement: Shared evaluator copies stay identical to the source
Where a client needs pure check-evaluation code that the server also runs, it SHALL use a vendored copy that is byte-identical to the mobile repository's version, and CI SHALL fail when they differ.

#### Scenario: Evaluator changed only in the web copy
- **WHEN** a file in the web repository's vendored evaluator folder differs from the mobile repository's `_shared` file of the same name
- **THEN** the drift check fails and tells the developer to run the sync command

### Requirement: Unsafe historical migrations are retired, not applied
Migrations known to be broken or unsafe SHALL be kept only for reference in a folder that migration tooling does not apply, with the reason recorded.

#### Scenario: Supabase CLI applies migrations
- **WHEN** `supabase db push` or `supabase migration up` runs from the mobile repository
- **THEN** the retired web-only migrations are not applied

### Requirement: Applied state can be inspected without changing it
The project SHALL provide a read-only query that lists which migrations a database has applied and detects known-bad objects (such as the broken evidence-delete audit trigger).

#### Scenario: Owner checks the live database
- **WHEN** the owner runs the inspection query against a database
- **THEN** it returns applied migration versions and whether `trg_audit_evidence_delete` exists, and it modifies nothing
