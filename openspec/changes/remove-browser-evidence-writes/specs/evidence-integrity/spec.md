# Spec Delta

## Purpose

Ensure that evidence counted toward readiness is either collected by trusted server code or approved by a human reviewer, so that no single user can manufacture "automated" or "approved" evidence from a client.

## ADDED Requirements

### Requirement: Clients can only create manual evidence awaiting review
When a signed-in user creates evidence, the evidence SHALL have source `manual` and status `pending`, regardless of the values the client sends. A client attempt to create evidence with any automated source SHALL be refused.

#### Scenario: Client sends approved status
- **WHEN** a member uploads manual evidence with status `approved`
- **THEN** the evidence is stored with status `pending` and no reviewer

#### Scenario: Client claims an automated source
- **WHEN** a member inserts evidence with source `github` or `aws_snapshot`
- **THEN** the insert is refused with a message that automated evidence is collected by the server

### Requirement: Automated evidence is created only by trusted server code
Evidence with an automated source, and its check results, SHALL be created only by server-side collectors running with service credentials, and SHALL carry the raw payload, its SHA-256 hash and the rule version used.

#### Scenario: Scheduled GitHub scan
- **WHEN** the server scans a connected GitHub repository
- **THEN** one evidence record with the payload hash and one check result per check and control are stored

### Requirement: Unavailable collection fails without side effects
When server-side collection is unavailable, a scan the user starts SHALL fail with a message explaining what to do, and SHALL NOT write any evidence, check result or readiness change.

#### Scenario: Edge function is down
- **WHEN** a user runs a GitHub scan and the collection service returns an error
- **THEN** the user sees an error that names the service and suggests retrying or checking the connection, and no evidence or check results are created

### Requirement: Pasted configuration is treated as manual evidence
The product SHALL NOT evaluate user-pasted cloud configuration as automated evidence. A configuration export a customer wants to share SHALL be uploaded as manual evidence and go through review.

#### Scenario: Admin pastes an AWS snapshot in Settings
- **WHEN** an admin pastes AWS snapshot JSON in the new connection dialog and submits it
- **THEN** it is stored as a manual evidence file with status pending, no check results are created, and the admin is told it counts once a reviewer approves it
