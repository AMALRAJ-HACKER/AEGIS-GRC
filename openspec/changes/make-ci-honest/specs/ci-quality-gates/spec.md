# Spec Delta

## Purpose

Make continuous integration a real control: a change cannot appear verified unless its tests, type checks, security audit and schema checks actually passed, and reports state the true outcome.

## ADDED Requirements

### Requirement: Failing checks fail the pipeline
The CI pipeline for each repository SHALL fail when unit tests fail, type checking fails, lint reports errors, the dependency audit reports an unaccepted high or critical advisory, or the schema drift check fails.

#### Scenario: A unit test fails
- **WHEN** a pull request makes one unit test fail
- **THEN** the unit test job fails and the pull request check is red

#### Scenario: New high-severity advisory
- **WHEN** `npm audit` reports a high advisory that is not in the accepted list
- **THEN** the security audit job fails and names the advisory

### Requirement: Accepted advisories are explicit and expire
An advisory MAY be accepted only through a committed allowlist entry that has a reason and an expiry date. An expired entry SHALL no longer suppress the advisory.

#### Scenario: Allowlist entry expires
- **WHEN** the expiry date of an accepted advisory has passed
- **THEN** the audit job fails for that advisory again

### Requirement: Reports state real outcomes
Pipeline summaries SHALL report each stage's actual result and SHALL NOT state a stage passed unless it did.

#### Scenario: Unit tests failed
- **WHEN** the unit test job fails
- **THEN** the summary marks unit tests as failed and does not say all stages passed

### Requirement: Unit test runs contain only unit tests
The unit test command SHALL collect only unit test files, so browser end-to-end suites with their own runner do not appear as failures.

#### Scenario: Local unit test run
- **WHEN** a developer runs `npm test` in the web repository
- **THEN** only `src/**/*.test.*` files run, and the exit code reflects their result
