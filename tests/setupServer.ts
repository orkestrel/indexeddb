import type { Matrix } from '@orkestrel/test'
import { fileURLToPath } from 'node:url'
import { readMatrix } from '@orkestrel/test/server'

/** Resolves the workspace directory holding Markdown decision matrices for `@orkestrel/indexeddb`. */
export const INDEXEDDB_MATRIX_DIRECTORY: URL = new URL('./fixtures/matrices', import.meta.url)

/** Reads and parses `tests/fixtures/matrices/indexeddb.md` from disk in Node verification runs. */
export function readIndexedDBMatrix(): Matrix {
	return readMatrix(fileURLToPath(INDEXEDDB_MATRIX_DIRECTORY), 'indexeddb')
}
