import {
	collectMatrixOwed,
	scanMatrix,
	scanMatrixConflicts,
	scanMatrixSpoken,
	scanMatrixTransitions,
	scanMatrixUnlisted,
} from '@orkestrel/test'
import { describe, expect, it } from 'vitest'
import {
	INDEXEDDB_DB_EVENTS,
	INDEXEDDB_DB_STATES,
	INDEXEDDB_FAULT_SOURCES,
	INDEXEDDB_SPOKEN_RULES,
	INDEXEDDB_SURFACES,
	INDEXEDDB_TX_EVENTS,
	INDEXEDDB_TX_STATES,
} from './setupBrowser.js'
import {
	readIndexedDBMatrix,
	TLA_CASES,
	TLA_FIXTURES_DIRECTORY,
	WORKSPACE_ROOT,
} from './setupServer.js'
import { existsSync } from 'node:fs'

describe('indexeddb matrix structural verification', () => {
	it('passes structural, conflict, transition, catalog, and spoken scans in Node', () => {
		const matrix = readIndexedDBMatrix()

		expect(matrix.rows).toHaveLength(37)
		expect(matrix.findings).toEqual([])
		expect(scanMatrix(matrix)).toEqual([])
		expect(scanMatrixConflicts(matrix.rows, 'ruled')).toEqual([])
		expect(scanMatrixConflicts(matrix.rows, 'today')).toEqual([])
		expect(collectMatrixOwed([matrix])).toEqual([])
		expect(
			scanMatrixTransitions(matrix, {
				states: INDEXEDDB_DB_STATES,
				events: INDEXEDDB_DB_EVENTS,
				initial: ['idle'],
				terminal: ['closed'],
				guards: [{ surface: 'database' }],
				time: 'ruled',
			}),
		).toEqual([])
		expect(
			scanMatrixTransitions(matrix, {
				states: INDEXEDDB_TX_STATES,
				events: INDEXEDDB_TX_EVENTS,
				from: 'txFrom',
				event: 'txEvent',
				to: 'txTo',
				initial: ['active'],
				terminal: ['finished'],
				guards: [{ surface: 'transaction' }],
				time: 'ruled',
			}),
		).toEqual([])
		expect(scanMatrixUnlisted(matrix, 'surface', INDEXEDDB_SURFACES)).toEqual([])
		expect(scanMatrixUnlisted(matrix, 'faultSource', INDEXEDDB_FAULT_SOURCES)).toEqual([])
		expect(scanMatrixSpoken(matrix, INDEXEDDB_SPOKEN_RULES)).toEqual([])
	})

	it('points at existing workspace and TLA fixture directories with frozen cases', () => {
		expect(existsSync(WORKSPACE_ROOT)).toBe(true)
		expect(existsSync(TLA_FIXTURES_DIRECTORY)).toBe(true)
		expect(Object.isFrozen(TLA_CASES)).toBe(true)
		expect(TLA_CASES.length).toBeGreaterThan(0)
	})
})
