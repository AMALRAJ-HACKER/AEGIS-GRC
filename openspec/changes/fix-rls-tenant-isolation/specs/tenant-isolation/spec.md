# Spec Delta

## Purpose

Guarantee that a signed-in user can only read and change data belonging to organizations they are an active member of, that the shared framework catalog can only be changed by the platform, and that compliance results cannot be forged from a client.

## ADDED Requirements

### Requirement: Child records inherit their parent's organization boundary
A user SHALL be able to insert, update or delete a child record (evidence version, evidence-control link, task comment, audit finding, AI message) only when the parent record belongs to an organization in which the user is an active member.

#### Scenario: Cross-tenant child insert is refused
- **WHEN** a member of organization A inserts a task comment whose task belongs to organization B
- **THEN** the database refuses the insert with a row-level security error and no row is written

#### Scenario: Same-tenant child insert succeeds
- **WHEN** a member of organization A inserts a task comment on a task of organization A
- **THEN** the comment is stored

### Requirement: Profiles are visible only to people who share an organization
A user SHALL be able to read their own profile and the profiles of users with whom they share at least one active organization membership, and no other profiles.

#### Scenario: Stranger's profile is hidden
- **WHEN** a user queries profiles
- **THEN** profiles of users who share no active organization with them are not returned

#### Scenario: Teammate's profile is visible
- **WHEN** two users are active members of the same organization
- **THEN** each can read the other's name and email

### Requirement: Compliance results are written only by the server
Check results SHALL be created only by trusted server code (service role). Signed-in users SHALL be able to read their organization's results but SHALL NOT insert, update or delete them.

#### Scenario: Client forges a passing result
- **WHEN** a signed-in member inserts a check result with result `pass` for their own organization
- **THEN** the insert is refused and readiness is unchanged

### Requirement: The global framework catalog is platform-managed
Frameworks without an owning organization (the global catalog) and their controls SHALL be readable by every signed-in user and writable only by trusted server code. No organization role, including `super_admin` of a workspace, SHALL be able to change them.

#### Scenario: Workspace super admin edits a catalog control
- **WHEN** a user who is `super_admin` of their workspace updates a SOC 2 catalog control
- **THEN** the update is refused

### Requirement: Custom frameworks are private to their organization
A framework with an owning organization SHALL be readable only by members of that organization and writable only by its admins, together with its controls.

#### Scenario: Custom framework hidden from other tenants
- **WHEN** organization A creates a custom framework
- **THEN** members of organization B do not see it or its controls

#### Scenario: Admin adds controls to own custom framework
- **WHEN** an admin of organization A adds controls to A's custom framework
- **THEN** the controls are stored and visible to A's members

### Requirement: Evidence deletion is admin-only and audited
Only organization admins SHALL be able to delete evidence, and every deletion SHALL write an activity log entry recording who deleted what.

#### Scenario: Non-admin deletes evidence
- **WHEN** a `grc_analyst` deletes an evidence record
- **THEN** the delete is refused

#### Scenario: Admin deletes evidence
- **WHEN** an `org_admin` deletes an evidence record
- **THEN** the record is removed and an `evidence_deleted` activity log entry names the actor and the evidence title

### Requirement: Privileged database functions resolve names safely
Every SECURITY DEFINER function in the public schema SHALL run with a fixed search path so that objects created by users cannot change which tables or functions it uses.

#### Scenario: Function configuration check
- **WHEN** the database catalog is queried for SECURITY DEFINER functions in `public`
- **THEN** every one of them has a `search_path` setting
