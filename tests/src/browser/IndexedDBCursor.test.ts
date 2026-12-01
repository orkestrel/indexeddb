import { IndexedDBError, rangeFromKey } from '@src/browser'
import { afterEach, describe, expect, it } from 'vitest'
import { captureError, createTeardown } from '@orkestrel/test'
import {
	createTestDatabase,
	drainCursor,
	errorCode,
	seedNonRecord,
	seedStore,
	updateCursor,
} from '../../setupBrowser.js'

// `IndexedDBCursorInterface` in real Chromium, obtained from a store or index
// cursor: the position snapshot (`cursor` / `source` / `key` / `primary` /
// `value` / `direction`), the moves (`continue` / `seek` / `advance`), the
// in-place `update` / `remove`, and the `RECORD` raise at the `value` read of a
// stored value that is no record. The position is read eagerly at construction
// because IndexedDB reuses the live cursor object on advance, so we assert it
// against the recorded `IndexedDBCursor`, not a re-read. Each test opens a
// uniquely-named database through the shared opener.

const teardown = createTeardown()

describe('IndexedDBCursor', () => {
	afterEach(teardown.destroy)

	// The plain `users` seed (primary key `id`, three numbered rows) lives in
	// `setupBrowser.ts` (`.claude/rules/tests.md` § Shared test infrastructure);
	// each call adds its cleanup to this file's
	// `teardown` list.
	describe('indexedDBCursor — position snapshot', () => {
		it('snapshots key / primary / value / direction / source at the current record', async () => {
			const db = await seedStore(teardown)
			const cursor = await db.store('users').cursor()
			expect(cursor).not.toBeNull()
			if (!cursor) throw new Error('expected cursor')
			expect(cursor.key).toBe('a')
			expect(cursor.primary).toBe('a')
			expect(cursor.value).toEqual({ id: 'a', n: 1 })
			expect(cursor.direction).toBe('next')
			expect(cursor.source).toBeInstanceOf(IDBObjectStore)
			expect(cursor.cursor).toBeInstanceOf(IDBCursorWithValue)
		})

		it('opens in reverse with the prev direction', async () => {
			const db = await seedStore(teardown)
			const cursor = await db.store('users').cursor({ direction: 'prev' })
			expect(cursor).not.toBeNull()
			if (!cursor) throw new Error('expected cursor')
			expect(cursor.direction).toBe('prev')
			const seen = await drainCursor(cursor)
			expect(seen.map((step) => step.value.id)).toEqual(['c', 'b', 'a'])
		})
	})

	describe('indexedDBCursor — moves', () => {
		it('advances one record at a time, then returns null at the end', async () => {
			const db = await seedStore(teardown)
			const cursors = await drainCursor(await db.store('users').cursor())
			const visited = cursors.map((cursor) => String(cursor.value.id))
			expect(visited).toEqual(['a', 'b', 'c'])
		})

		it('skips ahead to a given key when continuing', async () => {
			const db = await seedStore(teardown)
			const first = await db.store('users').cursor()
			expect(first).not.toBeNull()
			if (!first) throw new Error('expected cursor')
			const jumped = await first.continue('c')
			expect(jumped?.value).toEqual({ id: 'c', n: 3 })
			expect(await jumped?.continue()).toBeNull()
		})

		it('skips forward by count records when advancing', async () => {
			const db = await seedStore(teardown)
			const first = await db.store('users').cursor()
			expect(first).not.toBeNull()
			if (!first) throw new Error('expected cursor')
			const skipped = await first.advance(2)
			expect(skipped?.value).toEqual({ id: 'c', n: 3 })
		})

		it('seeks to a given index key and primary key', async () => {
			// Several rows share the index key 30, so `seek(30, primary)` lands on a
			// specific one — exactly what `continuePrimaryKey` is for.
			const { db, cleanup } = await createTestDatabase({
				users: { path: 'id', indexes: [{ name: 'byAge', path: 'age' }] },
			})
			teardown.add(cleanup)
			await db.store('users').set([
				{ id: 'a', age: 30 },
				{ id: 'b', age: 30 },
				{ id: 'c', age: 30 },
			])
			const cursor = await db.store('users').index('byAge').cursor()
			expect(cursor).not.toBeNull()
			if (!cursor) throw new Error('expected cursor')
			expect(cursor.primary).toBe('a')
			const sought = await cursor.seek(30, 'c')
			expect(sought?.primary).toBe('c')
			expect(sought?.value).toEqual({ id: 'c', age: 30 })
		})

		it('rejects seek on a store cursor, whose source is not an index', async () => {
			// `continuePrimaryKey` is defined for an index cursor alone, so the native
			// call raises on a store cursor. `src/browser/types.ts` and the guide
			// publish the code a consumer catches here, so this case drives the move
			// and reads what Chromium actually produces rather than what the
			// specification implies.
			const db = await seedStore(teardown)
			const cursor = await db.store('users').cursor()
			expect(cursor).not.toBeNull()
			if (!cursor) throw new Error('expected cursor')
			const onSeek = await cursor.seek('a', 'a').catch((error: unknown) => error)
			expect(onSeek).toBeInstanceOf(IndexedDBError)
			expect(errorCode(onSeek)).toBe('UNKNOWN')
		})
	})

	describe('indexedDBCursor — in-place mutation', () => {
		it('updates and removes the record at the current position', async () => {
			const db = await seedStore(teardown)
			await updateCursor(await db.store('users').cursor())
			const users = db.store('users')
			expect(await users.get('a')).toEqual({ id: 'a', n: 10 })
			expect(await users.get('b')).toBeUndefined()
			expect(await users.get('c')).toEqual({ id: 'c', n: 30 })
		})

		it('returns the key and refreshes the cursor value on update', async () => {
			const db = await seedStore(teardown)
			const cursor = await db.store('users').cursor()
			expect(cursor).not.toBeNull()
			if (!cursor) throw new Error('expected cursor')
			const key = await cursor.update({ id: 'a', n: 99 })
			expect(key).toBe('a')
			expect(cursor.value).toEqual({ id: 'a', n: 99 })
		})

		it('rejects update on an index cursor with READONLY (its transaction is readonly)', async () => {
			const { db, cleanup } = await createTestDatabase({
				users: { path: 'id', indexes: [{ name: 'byAge', path: 'age' }] },
			})
			teardown.add(cleanup)
			await db.store('users').set({ id: 'a', age: 20 })
			const cursor = await db.store('users').index('byAge').cursor()
			expect(cursor).not.toBeNull()
			if (!cursor) throw new Error('expected cursor')
			const onUpdate = await cursor.update({ id: 'a', age: 21 }).catch((error: unknown) => error)
			expect(onUpdate).toBeInstanceOf(IndexedDBError)
			expect(errorCode(onUpdate)).toBe('READONLY')
			// The store still holds the original row — the readonly cursor could not write.
			expect(await db.store('users').get('a')).toEqual({ id: 'a', age: 20 })
		})

		it('rejects remove on an index cursor with READONLY (its transaction is readonly)', async () => {
			const { db, cleanup } = await createTestDatabase({
				users: { path: 'id', indexes: [{ name: 'byAge', path: 'age' }] },
			})
			teardown.add(cleanup)
			await db.store('users').set({ id: 'a', age: 20 })
			// A fresh cursor for `remove` — a failed `update` earlier can invalidate its
			// own cursor/request, so `remove` is asserted on an independent cursor
			// rather than chained after a failed `update` on the same one.
			const cursor = await db.store('users').index('byAge').cursor()
			expect(cursor).not.toBeNull()
			if (!cursor) throw new Error('expected cursor')
			const onRemove = await cursor.remove().catch((error: unknown) => error)
			expect(onRemove).toBeInstanceOf(IndexedDBError)
			expect(errorCode(onRemove)).toBe('READONLY')
			expect(await db.store('users').get('a')).toEqual({ id: 'a', age: 20 })
		})
	})

	describe('indexedDBCursor — ranges', () => {
		it('honours the cursor query range', async () => {
			const db = await seedStore(teardown)
			const seen = await drainCursor(await db.store('users').cursor({ query: rangeFromKey('b') }))
			expect(seen.map((step) => step.value.id)).toEqual(['b', 'c'])
		})
	})

	describe('indexedDBCursor — long walks over one re-armed request', () => {
		it('walks every record in key order across as many re-arms of one shared request', async () => {
			// A walk drives ONE `IDBRequest`, re-armed by each move, and every move adds
			// a listener pair through `promisifyRequest`. No assertion in this suite can
			// observe a listener count, so the detachment `promisifyRequest` performs is
			// an internal correctness change; what this case pins is the walk's result
			// over enough re-arms that a stale listener resolving an already-settled
			// promise would show up as a wrong or short traversal.
			const { db, cleanup } = await createTestDatabase({ users: { path: 'id' } })
			teardown.add(cleanup)
			const ids = Array.from({ length: 24 }, (_, index) => `u${String(index).padStart(2, '0')}`)
			await db.store('users').set(ids.map((id) => ({ id })))
			const seen = await drainCursor(await db.store('users').cursor())
			expect(seen.map((cursor) => cursor.value.id)).toEqual(ids)
			expect(seen.map((cursor) => cursor.key)).toEqual(ids)
		})
	})

	describe('indexedDBCursor — a stored value that is no record', () => {
		it('raises RECORD at the value read, naming the store and the key, and still removes the entry', async () => {
			const db = await seedNonRecord(teardown, 7310)
			const first = await db.store('books').cursor()
			expect(first?.value).toEqual({ title: 'Atlas', length: 412 })
			const stopped = first ? await first.continue() : first
			expect(stopped?.key).toBe('b')
			expect(stopped?.primary).toBe('b')
			const caught = captureError(() => stopped?.value)
			expect(caught).toBeInstanceOf(IndexedDBError)
			expect(errorCode(caught)).toBe('RECORD')
			expect(caught).toHaveProperty('context', { store: 'books', key: 'b' })
			expect(String(caught)).not.toContain('7310')
			await stopped?.remove()
			const last = stopped ? await stopped.continue() : stopped
			expect(last?.value).toEqual({ title: 'Codex', length: 96 })
			expect(await db.store('books').keys()).toEqual(['a', 'c'])
		})

		it('names the index and the primary key on an index cursor', async () => {
			const db = await seedNonRecord(teardown, 'xyz')
			const first = await db.store('books').index('byLength').cursor()
			expect(first?.key).toBe(3)
			expect(first?.primary).toBe('b')
			const caught = captureError(() => first?.value)
			expect(errorCode(caught)).toBe('RECORD')
			expect(caught).toHaveProperty('context', { store: 'books', index: 'byLength', key: 'b' })
			expect(String(caught)).not.toContain('xyz')
			const next = first ? await first.continue() : first
			expect(next?.value).toEqual({ title: 'Codex', length: 96 })
		})
	})
})
