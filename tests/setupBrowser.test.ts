import type { StoreDefinition } from '@src/browser'
import type { TransactionReading } from './setupBrowser.js'
import {
	createIndexedDBDatabase,
	ERROR_CODES,
	IndexedDBError,
	promisifyTransaction,
} from '@src/browser'
import { isFunction } from '@orkestrel/contract'
import { createRecorder, createTeardown, executeScenarios } from '@orkestrel/test'
import { afterEach, describe, expect, it } from 'vitest'
import {
	buildIndexedDBScenarios,
	collectIndexedDBMatrixCases,
	createChangingOptions,
	createDatabaseCleanup,
	createIdleDatabase,
	createIndexedDBScenarioContext,
	createShiftingOptions,
	createShiftingStores,
	createTestDatabase,
	createTransactionPatch,
	drainCursor,
	dropDatabase,
	errorCode,
	IndexLike,
	MESSAGE_NAMES,
	migrateNothing,
	mintDatabase,
	OptionsLike,
	readCounter,
	readFault,
	readIndexes,
	readRecordClaim,
	readStores,
	recordTransactions,
	REFUSED_OPTIONS,
	removeInactive,
	restoreIndexedDBProperty,
	SEED_BOOK_STORES,
	SEED_STORE_STORES,
	SEED_USER_STORES,
	seedNonRecord,
	seedStore,
	seedUsers,
	StoreLike,
	updateCursor,
} from './setupBrowser.js'

const teardown = createTeardown()

// The browser test setup module's proof (`tests/setupBrowser.ts`). Its subject is the exported
// test infrastructure the `src:browser` suites are driven over, running inside `setup:browser`
// against real Chromium IndexedDB storage.

describe('mintDatabase', () => {
	it('returns a name no earlier call returned', () => {
		const names = [mintDatabase(), mintDatabase(), mintDatabase(), mintDatabase()]
		expect(new Set(names).size).toBe(names.length)
	})

	it('numbers every name from one shared counter, whatever the prefix', () => {
		const first = readCounter(mintDatabase())
		const prefixed = readCounter(mintDatabase('indexeddb-proof'))
		const last = readCounter(mintDatabase())
		expect(prefixed).toBe(first + 1)
		expect(last).toBe(prefixed + 1)
	})

	it('writes the caller prefix ahead of the counter, and defaults it to terrain-idb', () => {
		const defaulted = mintDatabase()
		expect(defaulted.slice(0, defaulted.lastIndexOf('-'))).toBe('terrain-idb')

		const named = mintDatabase('indexeddb-proof')
		expect(named.slice(0, named.lastIndexOf('-'))).toBe('indexeddb-proof')
	})
})

describe('errorCode', () => {
	it('reports the code of an IndexedDBError, for every code the wrapper maps', () => {
		for (const code of Object.values(ERROR_CODES)) {
			expect(errorCode(new IndexedDBError(code, 'raised for the proof'))).toBe(code)
		}
	})

	it('reports undefined for a value that is not an IndexedDBError', () => {
		expect(errorCode(new Error('plain'))).toBeUndefined()
		expect(errorCode(new TypeError('sibling error class'))).toBeUndefined()
		expect(errorCode({ name: 'IndexedDBError', code: 'CONSTRAINT' })).toBeUndefined()
		expect(errorCode('CONSTRAINT')).toBeUndefined()
		expect(errorCode(undefined)).toBeUndefined()
		expect(errorCode(null)).toBeUndefined()
	})
})

describe('MESSAGE_NAMES', () => {
	it('carries one name with both quote characters and one past the 64 characters a preview keeps', () => {
		const [quoted, long] = MESSAGE_NAMES
		expect(quoted?.name).toContain("'")
		expect(quoted?.name).toContain('"')
		expect(long?.name.length).toBeGreaterThan(64)
		expect(long?.shown.endsWith('…')).toBe(true)
	})
})

describe('migrateNothing', () => {
	it('returns undefined, bound or not', () => {
		expect(migrateNothing()).toBeUndefined()
		expect(migrateNothing.bind(undefined)()).toBeUndefined()
	})
})

describe('createShiftingOptions', () => {
	it('answers the next name at each read, records each read, and answers empty past the last', () => {
		const reads = createRecorder<[string]>()
		const options = createShiftingOptions(['catalogue', 'archive'], reads)
		expect([options.name, options.name, options.name]).toEqual(['catalogue', 'archive', ''])
		expect(reads.calls).toEqual([['name'], ['name'], ['name']])
	})
})

describe('createChangingOptions', () => {
	it('answers from the first answers once, then from the later answers, recording each read', () => {
		const reads = createRecorder<[string]>()
		const kept = createRecorder<[]>()
		const replaced = createRecorder<[]>()
		const first = { name: 'catalogue', version: 1, upgrade: kept.handler }
		const later = { name: 'archive', version: 3, upgrade: replaced.handler }
		const options = createChangingOptions(first, later, reads)
		expect([options.name, options.name]).toEqual(['catalogue', 'archive'])
		expect([options.version, options.version]).toEqual([1, 3])
		expect([options.upgrade, options.upgrade]).toEqual([first.upgrade, later.upgrade])
		expect(reads.calls).toEqual([
			['name'],
			['name'],
			['version'],
			['version'],
			['upgrade'],
			['upgrade'],
		])
	})
})

describe('createShiftingStores', () => {
	it('answers id for the books path and records each read', () => {
		const reads = createRecorder<[string]>()
		const stores = createShiftingStores(reads)
		expect(stores.books?.path).toBe('id')
		expect(reads.calls).toEqual([['path']])
	})
})

describe('REFUSED_OPTIONS', () => {
	it('labels each case once and gives each a message', () => {
		const labels = REFUSED_OPTIONS.map((refused) => refused.label)
		expect(new Set(labels).size).toBe(labels.length)
		expect(REFUSED_OPTIONS.filter((refused) => refused.message.length === 0)).toEqual([])
	})
})

describe('readFault', () => {
	it('reads the code, context, and message an IndexedDBError carries', () => {
		const error = new IndexedDBError('RECORD', 'Stored value is not a record', undefined, {
			store: 'books',
			key: 'b',
		})
		expect(readFault(error)).toEqual({
			code: 'RECORD',
			context: { store: 'books', key: 'b' },
			message: 'Stored value is not a record',
		})
	})

	it('reports no code for a value that is not an IndexedDBError, with its text as the message', () => {
		expect(readFault(undefined)).toEqual({
			code: undefined,
			context: undefined,
			message: 'undefined',
		})
		expect(readFault(new Error('plain'))).toEqual({
			code: undefined,
			context: undefined,
			message: 'Error: plain',
		})
	})
})

describe('drainCursor', () => {
	it('collects nothing from an empty source, rather than throwing on the null cursor', async () => {
		expect(await drainCursor(null)).toEqual([])
	})
})

describe('createDatabaseCleanup', () => {
	it('returns its cleanup without reaching storage', () => {
		// `createIndexedDBDatabase` connects lazily and touches `globalThis.indexedDB` only
		// inside `connect()`, so the handle this builds exists under a Node project with no
		// storage at all. What the cleanup then does is proven by every browser suite that
		// opens a database through `createTestDatabase` and tears it down.
		const name = mintDatabase('indexeddb-cleanup')
		const db = createIndexedDBDatabase({ name, stores: SEED_STORE_STORES })
		expect(isFunction(createDatabaseCleanup(db, name))).toBe(true)
	})
})

describe('SEED_USER_STORES', () => {
	it('declares one users store keyed by id', () => {
		expect(readStores(SEED_USER_STORES)).toEqual(['users'])
		expect(SEED_USER_STORES.users.path).toBe('id')
	})

	it('declares the byAge and byEmail indexes the IndexedDBIndex suite reads back', () => {
		// What `tests/src/browser/IndexedDBIndex.test.ts` asserts off the live store: `byAge`
		// indexes `age` and is not unique, `byEmail` indexes `email` and is unique.
		expect(readIndexes(SEED_USER_STORES.users)).toEqual({
			byAge: ['age', false],
			byEmail: ['email', true],
		})
	})
})

describe('SEED_STORE_STORES', () => {
	it('declares one users store keyed by id', () => {
		expect(readStores(SEED_STORE_STORES)).toEqual(['users'])
		expect(SEED_STORE_STORES.users.path).toBe('id')
	})

	it('declares no secondary index, so the cursor suite walks the primary key alone', () => {
		expect(readIndexes(SEED_STORE_STORES.users)).toEqual({})
	})
})

describe('SEED_BOOK_STORES', () => {
	it('declares one out-of-line books store, so seedNonRecord passes each key itself', () => {
		expect(readStores(SEED_BOOK_STORES)).toEqual(['books'])
		const books: StoreDefinition = SEED_BOOK_STORES.books
		expect(books.path).toBeUndefined()
	})

	it('declares the non-unique byLength index the index and cursor suites read a string through', () => {
		// What `tests/src/browser/IndexedDBIndex.test.ts` reads off the live store: a string value
		// lands under its `length`, so `byLength` holds index key 3 for `'xyz'`.
		expect(readIndexes(SEED_BOOK_STORES.books)).toEqual({ byLength: ['length', false] })
	})
})

describe('setupBrowser — IndexedDB storage and matrix helpers', () => {
	afterEach(teardown.destroy)

	describe('dropDatabase', () => {
		it('deletes a closed IndexedDB database so reopening starts empty', async () => {
			const name = mintDatabase('drop-proof')
			const first = createIndexedDBDatabase({ name, stores: SEED_STORE_STORES })
			await first.connect()
			await first.store('users').set({ id: 'a', n: 1 })
			first.close()

			await dropDatabase(name)

			const second = createIndexedDBDatabase({ name, stores: SEED_STORE_STORES })
			teardown.add(createDatabaseCleanup(second, name))
			await second.connect()
			expect(await second.store('users').count()).toBe(0)
		})
	})

	describe('createTestDatabase', () => {
		it('opens a connected database and provides a working cleanup', async () => {
			const { db, name, cleanup } = await createTestDatabase(SEED_STORE_STORES, {
				prefix: 'create-test-db',
				version: 2,
			})
			expect(db.open).toBe(true)
			expect(db.version).toBe(2)
			expect(name.startsWith('create-test-db-')).toBe(true)
			await db.store('users').set({ id: 'x', n: 9 })
			await cleanup()
			expect(db.open).toBe(false)
		})
	})

	describe('seedUsers', () => {
		it('seeds three indexed user rows and registers cleanup', async () => {
			const db = await seedUsers(teardown)
			expect(await db.store('users').keys()).toEqual(['a', 'b', 'c'])
			expect(await db.store('users').index('byEmail').get('b@x.io')).toEqual({
				id: 'b',
				age: 30,
				email: 'b@x.io',
			})
		})
	})

	describe('seedStore', () => {
		it('seeds three numbered user rows and registers cleanup', async () => {
			const db = await seedStore(teardown)
			expect(await db.store('users').records()).toEqual([
				{ id: 'a', n: 1 },
				{ id: 'b', n: 2 },
				{ id: 'c', n: 3 },
			])
		})
	})

	describe('seedNonRecord', () => {
		it('seeds two records around a non-record value at key b', async () => {
			const db = await seedNonRecord(teardown, 7310)
			expect(await db.store('books').keys()).toEqual(['a', 'b', 'c'])
			expect(await db.store('books').get('a')).toEqual({ title: 'Atlas', length: 412 })
		})
	})

	describe('class schema fixtures (IndexLike, StoreLike, OptionsLike)', () => {
		it('carries declared schema properties on each class fixture instance', () => {
			const indexLike = new IndexLike()
			const storeLike = new StoreLike()
			const optionsLike = new OptionsLike()
			expect(indexLike.name).toBe('byTitle')
			expect(indexLike.path).toBe('title')
			expect(storeLike.path).toBe('id')
			expect(optionsLike.name).toBe('catalogue')
			expect(optionsLike.stores).toEqual({})
		})
	})

	describe('readRecordClaim', () => {
		it('reads key methods and RECORD faults for a stored non-record value', async () => {
			const reading = await readRecordClaim()
			expect(reading.count).toBe(3)
			expect(reading.has).toBe(true)
			expect(reading.keys).toEqual(['a', 'b', 'c'])
			expect(reading.get.code).toBe('RECORD')
			expect(reading.resolve.code).toBe('RECORD')
			expect(reading.records.code).toBe('RECORD')
			expect(reading.value.code).toBe('RECORD')
		})
	})

	describe('updateCursor', () => {
		it('removes row b and multiplies n by ten for remaining cursor rows', async () => {
			const db = await seedStore(teardown)
			await db.write('users', async (transaction) => {
				await updateCursor(await transaction.store('users').cursor())
			})
			expect(await db.store('users').records()).toEqual([
				{ id: 'a', n: 10 },
				{ id: 'c', n: 30 },
			])
		})
	})

	describe('removeInactive', () => {
		it('deletes rows whose active flag is false while keeping active rows', async () => {
			const { db, cleanup } = await createTestDatabase(SEED_STORE_STORES)
			teardown.add(cleanup)
			await db.store('users').set([
				{ id: 'a', active: true },
				{ id: 'b', active: false },
				{ id: 'c', active: true },
			])
			await db.write('users', async (transaction) => {
				await removeInactive(await transaction.store('users').cursor())
			})
			expect(await db.store('users').keys()).toEqual(['a', 'c'])
		})
	})

	describe('restoreIndexedDBProperty', () => {
		it('deletes an own indexedDB property when undefined and restores a saved descriptor when defined', () => {
			const own = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB')
			try {
				const marker = { marker: 'restored' }
				restoreIndexedDBProperty({ value: marker, configurable: true, writable: true })
				expect(Object.getOwnPropertyDescriptor(globalThis, 'indexedDB')?.value).toBe(marker)

				restoreIndexedDBProperty(undefined)
				expect(Object.getOwnPropertyDescriptor(globalThis, 'indexedDB')).toBeUndefined()
			} finally {
				restoreIndexedDBProperty(own)
			}
		})
	})

	describe('collectIndexedDBMatrixCases', () => {
		it('collects distinct Chromium matrix cases across database, transaction, and operation surfaces', async () => {
			const cases = await collectIndexedDBMatrixCases()
			const surfaces = new Set(cases.map((entry) => entry.subject.surface))
			expect(cases.length).toBeGreaterThan(0)
			expect(surfaces).toEqual(new Set(['database', 'transaction', 'operation']))
		})
	})

	describe('createIndexedDBScenarioContext', () => {
		it('creates a named idle scenario database handle', async () => {
			const context = await createIndexedDBScenarioContext()
			teardown.add(createDatabaseCleanup(context.db, context.name))
			expect(context.name.startsWith('matrix-scenario-')).toBe(true)
			expect(context.db.open).toBe(false)
		})
	})

	describe('buildIndexedDBScenarios', () => {
		it('builds sequential scenarios that execute cleanly against Chromium storage', async () => {
			const scenarios = buildIndexedDBScenarios()
			expect(scenarios.length).toBeGreaterThan(0)
			await expect(
				executeScenarios(scenarios, createIndexedDBScenarioContext),
			).resolves.toBeUndefined()
		})
	})

	describe('createTransactionPatch', () => {
		it('records one reading per call and returns the transaction the native method opens', async () => {
			const { db, cleanup } = await createTestDatabase(SEED_STORE_STORES)
			teardown.add(cleanup)
			const readings: TransactionReading[] = []
			const patch = createTransactionPatch(IDBDatabase.prototype.transaction, readings)
			const write = patch.call(db.database, ['users'], 'readwrite')
			const read = patch.call(db.database, 'users')
			expect(readings).toEqual([
				{ stores: ['users'], mode: 'readwrite' },
				{ stores: ['users'], mode: 'readonly' },
			])
			expect([write.mode, read.mode]).toEqual(['readwrite', 'readonly'])
			await Promise.all([promisifyTransaction(write), promisifyTransaction(read)])
		})
	})

	describe('recordTransactions', () => {
		it('reads a native transaction the test opens itself, and none from a no-op', async () => {
			const { db, cleanup } = await createTestDatabase(SEED_STORE_STORES)
			teardown.add(cleanup)
			const opened = await recordTransactions(() =>
				Promise.all([
					promisifyTransaction(db.database.transaction(['users'], 'readwrite')),
					promisifyTransaction(db.database.transaction('users')),
				]),
			)
			expect(opened).toEqual([
				{ stores: ['users'], mode: 'readwrite' },
				{ stores: ['users'], mode: 'readonly' },
			])
			const idle = await recordTransactions(() => Promise.resolve(db.name))
			expect(idle).toEqual([])
		})

		it('restores the native method after a run that throws', async () => {
			const native = IDBDatabase.prototype.transaction
			const caught = await recordTransactions(() => Promise.reject(new Error('boom'))).catch(
				(error: unknown) => error,
			)
			expect(caught).toBeInstanceOf(Error)
			expect(IDBDatabase.prototype.transaction).toBe(native)
		})

		it('restores the native method after a run that settles', async () => {
			const native = IDBDatabase.prototype.transaction
			await recordTransactions(() => Promise.resolve())
			expect(IDBDatabase.prototype.transaction).toBe(native)
		})
	})

	describe('createIdleDatabase', () => {
		it('returns an idle handle under a name no earlier call returned', () => {
			const first = createIdleDatabase(teardown, SEED_STORE_STORES)
			const second = createIdleDatabase(teardown, SEED_STORE_STORES)
			expect([first.open, second.open]).toEqual([false, false])
			expect(second.name).not.toBe(first.name)
		})

		it('pins the version it is given, and leaves the version auto-managed without one', async () => {
			const pinned = createIdleDatabase(teardown, SEED_STORE_STORES, 3)
			const managed = createIdleDatabase(teardown, SEED_STORE_STORES)
			await pinned.connect()
			await managed.connect()
			expect([pinned.version, managed.version]).toEqual([3, 1])
		})

		it('adds a cleanup that closes the handle and deletes its database', async () => {
			const db = createIdleDatabase(teardown, SEED_STORE_STORES)
			const name = db.name
			await db.store('users').set({ id: 'a', n: 1 })
			await teardown.destroy()
			expect(db.open).toBe(false)
			const again = createIndexedDBDatabase({ name, stores: SEED_STORE_STORES })
			teardown.add(createDatabaseCleanup(again, name))
			await again.connect()
			expect(await again.store('users').count()).toBe(0)
		})
	})
})
