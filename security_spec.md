# Security Specification - Summer Dashboard

## Data Invariants
- `ideas`: Must belong to a user. `createdAt` must be server time.
- `calendarEvents`: Must belong to a user. `date` must be valid.
- `habits`: Document ID is `{userId}_{date}`. Must belong to the user identified in the ID.
- `test`: Read-only connection check.

## The "Dirty Dozen" Payloads

1. **Identity Spoofing (ideas)**: Create an idea with `userId` of another user.
2. **Identity Spoofing (calendarEvents)**: Create an event with `userId` of another user.
3. **Identity Spoofing (habits)**: Create a habit doc for another user's ID.
4. **State Shortcutting (ideas)**: Update an idea and change the `userId`.
5. **State Shortcutting (calendarEvents)**: Update an event and change the `userId`.
6. **Resource Poisoning (ideas)**: Create an idea with 1MB `text` field.
7. **Resource Poisoning (calendarEvents)**: Create an event with 1MB `title` field.
8. **Malicious Update (ideas)**: Update an idea you don't own.
9. **Malicious Update (calendarEvents)**: Update an event you don't own.
10. **Malicious Update (habits)**: Update habits you don't own.
11. **Shadow Update (ideas)**: Update an idea with extra "admin" field.
12. **Blanket Read (ideas)**: Try to list all ideas without filtering by `userId`.

## Test Runner Plan
- Implement `firestore.rules.test.ts` using `@firebase/rules-unit-testing`. (Note: I don't have the tester environment here, so I will focus on perfect rules first).
