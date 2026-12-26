# Code0 Usage Plan

Code0 is a required assistance tool for this assessment. It can help explain
existing code and proposed flows, but all findings must be independently
verified.

## 1. Repository architecture understanding

Ask Code0:
- Explain the purpose of each major folder and module.
- Identify the request flow from routes to models.
- Point out architecture boundaries and circular dependencies.

Inspect:
- `README.md`
- package manifests
- route, service, controller, and model files

Independently verify:
- Open the referenced files.
- Trace one real request with the running application or tests.

Evidence:
- A short repository map with file links and a representative request trace.

## 2. Authentication and authorization tracing

Ask Code0:
- Trace login, refresh, logout, and protected-route authorization.
- Identify which role and membership checks protect each endpoint.

Inspect:
- Auth middleware
- cookies and refresh-token logic
- route authorization middleware
- workspace membership queries

Independently verify:
- Review the code directly and run positive and negative authorization tests.

Evidence:
- Test cases showing unauthorized cross-workspace attempts are rejected.

## 3. Database relationships and indexes

Ask Code0:
- Explain document relationships and workspace isolation.
- Identify missing indexes or invalid parent references.

Inspect:
- Mongoose schemas
- compound and foreign-key-like indexes
- service queries

Independently verify:
- Validate schema output and run Mongoose query plans or representative tests.

Evidence:
- Schema summary and index list.

## 4. Frontend to backend request tracing

Ask Code0:
- Trace a form submission through React Query, Axios, routing, controller,
  service, validation, and database.

Inspect:
- API client
- feature hooks
- protected routes
- backend routes and validators

Independently verify:
- Run the flow in browser developer tools and through API tests.

Evidence:
- Successful request/response sample and UI behavior.

## 5. Bug and test review

Ask Code0:
- Review test failures and identify the smallest root-cause fix.
- Check whether tests cover isolation, authorization, validation, and edge cases.

Inspect:
- Test output
- failing source
- diff and test coverage

Independently verify:
- Reproduce the failure and rerun the smallest focused test.

Evidence:
- Before/after test result and brief root-cause note.

## 6. Current status note

No fabricated Code0 session transcripts or outputs are recorded in this
repository. The checklist above documents the intended independent-verification
workflow; actual Phase 1–10.5 implementation, reviews, and test results are
recorded in `DEVELOPMENT_PROGRESS.md` and `docs/testing-report.md`.
