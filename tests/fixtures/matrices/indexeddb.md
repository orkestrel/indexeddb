# IndexedDB

How do `IndexedDBDatabase`, `IndexedDBTransaction`, and IndexedDB schema/store operations transition across lifecycle states and map native or caller faults?

## Reading

- Each row is one rule: every non-blank condition cell must match for the row to fire.
- Blank condition cells impose no restriction on that column.
- `holds` rows describe implemented behavior verified against `'ruled'` and `'today'`.
- `owed <unit>` rows record target behavior not yet delivered; `out` rows are retired.

## Axes

| column      | part      | from                                                                                                                                                                                                                        |
| ----------- | --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| surface     | condition | Entry surface (`database`, `transaction`, `operation`)                                                                                                                                                                      |
| from        | condition | Database lifecycle state (`idle`, `open`, `closed`)                                                                                                                                                                         |
| event       | condition | Database operation (`connect`, `readWrite`, `storeAccess`, `externalClose`, `versionChange`, `close`, `drop`)                                                                                                               |
| txFrom      | condition | Transaction lifecycle state (`active`, `finished`)                                                                                                                                                                          |
| txEvent     | condition | Transaction operation (`storeInScope`, `storeOutOfScope`, `commit`, `abort`, `autoSettle`)                                                                                                                                  |
| faultSource | condition | Operation scenario (`badOptions`, `undeclaredStore`, `getterBeforeConnect`, `upgradeAbort`, `indexDiffers`, `duplicateAdd`, `resolveMiss`, `nonCloneable`, `nonRecordStored`, `readonlyCursorMutate`, `autoUpgradeMissing`) |
| to          | outcome   | Resulting database lifecycle state (`idle`, `open`, `closed`)                                                                                                                                                               |
| txTo        | outcome   | Resulting transaction lifecycle state (`active`, `finished`)                                                                                                                                                                |
| outcome     | outcome   | Observed behavioral verdict                                                                                                                                                                                                 |
| errorCode   | outcome   | Resulting `IndexedDBError.code` or `"none"` when succeeding cleanly                                                                                                                                                         |

## Database lifecycle

| id           | surface  | from   | event                                   | to     | outcome          | why                                                                                                     | state | today |
| ------------ | -------- | ------ | --------------------------------------- | ------ | ---------------- | ------------------------------------------------------------------------------------------------------- | ----- | ----- |
| indexeddb-1  | database | idle   | connect                                 | open   | connected        | Calling connect from idle opens the native IDBDatabase and marks the handle open.                       | holds |       |
| indexeddb-2  | database | idle   | readWrite                               | open   | lazyConnected    | Starting a readWrite transaction from idle connects lazily and commits the scope.                       | holds |       |
| indexeddb-3  | database | idle   | storeAccess                             | idle   | handleCreated    | Calling storeAccess from idle returns a store handle without opening a connection.                      | holds |       |
| indexeddb-4  | database | idle   | externalClose \| versionChange          | idle   | noopUnopened     | Firing externalClose or versionChange from idle is a no-op because no handle is open.                   | holds |       |
| indexeddb-5  | database | idle   | close                                   | closed | closedHandle     | Calling close from idle permanently closes the handle against later opens.                              | holds |       |
| indexeddb-6  | database | idle   | drop                                    | closed | deletedDatabase  | Calling drop from idle closes the handle and deletes the backing database cleanly.                      | holds |       |
| indexeddb-7  | database | open   | connect                                 | open   | reusedConnection | Calling connect from open resolves the already connected IDBDatabase without reopening.                 | holds |       |
| indexeddb-8  | database | open   | readWrite                               | open   | committedScope   | Running a readWrite transaction from open executes cleanly and leaves the handle open.                  | holds |       |
| indexeddb-9  | database | open   | storeAccess                             | open   | handleCreated    | Calling storeAccess from open returns a typed store handle while staying open.                          | holds |       |
| indexeddb-10 | database | open   | externalClose                           | idle   | retiredOnClose   | Firing externalClose from open clears the live connection while remaining lazily reopenable.            | holds |       |
| indexeddb-11 | database | open   | versionChange                           | idle   | yieldedVersion   | Firing versionChange from open closes the native connection cleanly so lazy reconnects pick new schema. | holds |       |
| indexeddb-12 | database | open   | close                                   | closed | closedHandle     | Calling close from open shuts the native connection and marks the handle closed.                        | holds |       |
| indexeddb-13 | database | open   | drop                                    | closed | deletedDatabase  | Calling drop from open closes the handle and deletes the database from origin storage.                  | holds |       |
| indexeddb-14 | database | closed | connect \| readWrite                    | closed | rejectedClosed   | Calling connect or readWrite from closed rejects with CLOSED and remains closed.                        | holds |       |
| indexeddb-15 | database | closed | storeAccess                             | closed | handleCreated    | Calling storeAccess from closed returns a lazy handle that defers connect checks until I/O.             | holds |       |
| indexeddb-16 | database | closed | externalClose \| versionChange \| close | closed | noopClosed       | Firing externalClose, versionChange, or close from closed leaves the handle idempotently closed.        | holds |       |
| indexeddb-17 | database | closed | drop                                    | closed | deletedDatabase  | Calling drop from closed ensures database deletion idempotently without throwing.                       | holds |       |

## Transaction lifecycle

| id           | surface     | txFrom   | txEvent         | txTo     | outcome        | why                                                                                              | state | today |
| ------------ | ----------- | -------- | --------------- | -------- | -------------- | ------------------------------------------------------------------------------------------------ | ----- | ----- |
| indexeddb-18 | transaction | active   | storeInScope    | active   | boundStore     | Requesting storeInScope from active returns an IndexedDBTransactionStore for that store.         | holds |       |
| indexeddb-19 | transaction | active   | storeOutOfScope | active   | threwNotFound  | Requesting storeOutOfScope from active throws NOT_FOUND while leaving the transaction active.    | holds |       |
| indexeddb-20 | transaction | active   | commit          | finished | flushedCommit  | Calling commit from active flushes early and marks finished true immediately.                    | holds |       |
| indexeddb-21 | transaction | active   | abort           | finished | rolledBack     | Calling abort from active rolls back writes and marks finished true immediately.                 | holds |       |
| indexeddb-22 | transaction | active   | autoSettle      | finished | settledByScope | Completing the owning scope settles the transaction through listener and marks finished true.    | holds |       |
| indexeddb-23 | transaction | finished | storeInScope    | finished | threwAborted   | Requesting storeInScope from finished rejects with ABORTED because the transaction is done.      | holds |       |
| indexeddb-24 | transaction | finished | storeOutOfScope | finished | threwNotFound  | Requesting storeOutOfScope from finished checks scope first and throws NOT_FOUND.                | holds |       |
| indexeddb-25 | transaction | finished | commit \| abort | finished | threwInactive  | Calling commit or abort from finished throws INACTIVE instead of mutating a settled transaction. | holds |       |
| indexeddb-26 | transaction | finished | autoSettle      | finished | noopFinished   | Firing autoSettle from finished leaves the settled transaction state unchanged.                  | holds |       |

## Fault mapping and schema decisions

| id           | surface   | faultSource          | outcome           | errorCode  | why                                                                                                 | state | today |
| ------------ | --------- | -------------------- | ----------------- | ---------- | --------------------------------------------------------------------------------------------------- | ----- | ----- |
| indexeddb-27 | operation | badOptions           | refusedSync       | DATA       | Constructing with badOptions outside the options contract throws DATA synchronously.                | holds |       |
| indexeddb-28 | operation | undeclaredStore      | refusedSync       | NOT_FOUND  | Accessing an undeclaredStore on the database throws NOT_FOUND synchronously.                        | holds |       |
| indexeddb-29 | operation | getterBeforeConnect  | refusedSync       | NOT_OPEN   | Reading the raw database getter under getterBeforeConnect throws NOT_OPEN synchronously.            | holds |       |
| indexeddb-30 | operation | upgradeAbort         | rolledBackUpgrade | UPGRADE    | An upgradeAbort throws UPGRADE and keeps the prior database version intact.                         | holds |       |
| indexeddb-31 | operation | indexDiffers         | refusedUpgrade    | UPGRADE    | Opening when indexDiffers from stored schema throws UPGRADE cleanly with store and index context.   | holds |       |
| indexeddb-32 | operation | duplicateAdd         | rejectedWrite     | CONSTRAINT | Calling add for a duplicate key under duplicateAdd rejects with CONSTRAINT.                         | holds |       |
| indexeddb-33 | operation | resolveMiss          | rejectedRead      | NOT_FOUND  | Calling resolve on an absent key under resolveMiss rejects with NOT_FOUND.                          | holds |       |
| indexeddb-34 | operation | nonCloneable         | rejectedWrite     | DATA       | Writing an unclonable function under nonCloneable rejects with DATA cleanly.                        | holds |       |
| indexeddb-35 | operation | nonRecordStored      | rejectedRead      | RECORD     | Reading a primitive stored through raw API under nonRecordStored rejects with RECORD cleanly.       | holds |       |
| indexeddb-36 | operation | readonlyCursorMutate | rejectedWrite     | READONLY   | Updating through an index cursor under readonlyCursorMutate rejects with READONLY cleanly.          | holds |       |
| indexeddb-37 | operation | autoUpgradeMissing   | bumpedSchema      | "none"     | Auto-managed reopen under autoUpgradeMissing bumps version and adds missing stores/indexes cleanly. | holds |       |
