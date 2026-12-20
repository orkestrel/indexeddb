import type { Matrix, TLACase } from '@orkestrel/test'
import { resolveRoot } from '@orkestrel/test'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readMatrix } from '@orkestrel/test/server'

/** Resolves the workspace directory holding Markdown decision matrices for `@orkestrel/indexeddb`. */
export const INDEXEDDB_MATRIX_DIRECTORY: URL = new URL('./fixtures/matrices', import.meta.url)

/** Reads and parses `tests/fixtures/matrices/indexeddb.md` from disk in Node verification runs. */
export function readIndexedDBMatrix(): Matrix {
	return readMatrix(fileURLToPath(INDEXEDDB_MATRIX_DIRECTORY), 'indexeddb')
}

/** Resolves the workspace root directory for citation checks in `tests/tree.test.ts`. */
export const WORKSPACE_ROOT: string = fileURLToPath(resolveRoot(import.meta))

/** Resolves the directory containing tracked TLA-ts specifications. */
export const TLA_FIXTURES_DIRECTORY: string = join(import.meta.dirname, 'fixtures', 'tla')

/** Lists the bounded TLA-ts specifications and their planted negative controls. */
export const TLA_CASES: readonly TLACase[] = Object.freeze([
	Object.freeze({
		name: 'databaseLifecycle',
		subjects: Object.freeze(['src/browser/IndexedDBDatabase.ts']),
		deadlock: false,
		invariants: Object.freeze([
			'noOpenAfterClose',
			'noOrphanedNativeOnClose',
			'staleClosePreservesNewerDb',
		]),
		states: 32,
		controls: Object.freeze([
			Object.freeze({
				target: 'noOpenAfterClose',
				from: "if (state.handle === 'closed') {\n\t\tstate.d1State = 'closed'\n\t\tstate.openPhase = 'rejected'\n\t\treturn\n\t}\n\tstate.acceptedAt = state.handle",
				to: 'state.acceptedAt = state.handle',
			}),
			Object.freeze({
				target: 'noOrphanedNativeOnClose',
				from: "if (state.handle === 'closed') {\n\t\tstate.d1State = 'closed'\n\t\tstate.openPhase = 'rejected'\n\t\treturn\n\t}",
				to: "if (state.handle === 'closed') {\n\t\tstate.openPhase = 'rejected'\n\t\treturn\n\t}",
			}),
			Object.freeze({
				target: 'staleClosePreservesNewerDb',
				from: "if (state.activeDb !== 'd1') return",
				to: '',
			}),
		]),
	}),
	Object.freeze({
		name: 'upgradeSettlement',
		subjects: Object.freeze(['src/browser/IndexedDBDatabase.ts']),
		deadlock: false,
		invariants: Object.freeze([
			'noResolveBeforeUpgradeSettles',
			'noOpenOnFailedUpgrade',
			'noLeakedNativeOnLateFailure',
		]),
		states: 32,
		controls: Object.freeze([
			Object.freeze({
				target: 'noResolveBeforeUpgradeSettles',
				from: "if (state.native !== 'pending') return\n\tstate.native = 'success'\n\tif (state.upgrade === 'running') return",
				to: "if (state.native !== 'pending') return\n\tstate.native = 'success'",
			}),
			Object.freeze({
				target: 'noOpenOnFailedUpgrade',
				from: "if (state.native !== 'success' || state.outcome !== 'pending') return\n\tif (state.upgrade === 'running') return\n\tif (state.upgrade === 'failed') {\n\t\tstate.nativeClosed = true\n\t\tstate.outcome = 'rejected'\n\t\treturn\n\t}",
				to: "if (state.native !== 'success' || state.outcome !== 'pending') return\n\tif (state.upgrade === 'running') return",
			}),
			Object.freeze({
				target: 'noLeakedNativeOnLateFailure',
				from: "if (state.native !== 'success' || state.outcome !== 'pending') return\n\tif (state.upgrade === 'running') return\n\tif (state.upgrade === 'failed') {\n\t\tstate.nativeClosed = true\n\t\tstate.outcome = 'rejected'\n\t\treturn\n\t}",
				to: "if (state.native !== 'success' || state.outcome !== 'pending') return\n\tif (state.upgrade === 'running') return\n\tif (state.upgrade === 'failed') {\n\t\tstate.outcome = 'rejected'\n\t\treturn\n\t}",
			}),
		]),
	}),
])
