// Traces: src/browser/IndexedDBDatabase.ts:146-160
// Traces: src/browser/IndexedDBDatabase.ts:189-211
// Traces: src/browser/IndexedDBDatabase.ts:251-275
// Traces: src/browser/IndexedDBDatabase.ts:461-469

interface DatabaseLifecycleState {
	handle: 'open' | 'closed'
	openPhase: 'idle' | 'first' | 'replace' | 'connected' | 'rejected'
	activeDb: 'none' | 'd1' | 'd2'
	d1State: 'none' | 'opening' | 'live' | 'closed'
	d2State: 'none' | 'opening' | 'live' | 'closed'
	acceptedAt: 'none' | 'open' | 'closed'
}

const state: DatabaseLifecycleState = {
	handle: 'open',
	openPhase: 'idle',
	activeDb: 'none',
	d1State: 'none',
	d2State: 'none',
	acceptedAt: 'none',
}

export function connectFirst(): void {
	if (state.handle === 'closed' || state.d1State !== 'none') return
	state.d1State = 'opening'
	state.openPhase = 'first'
}

export function finishFirst(): void {
	if (state.openPhase !== 'first') return
	if (state.handle === 'closed') {
		state.d1State = 'closed'
		state.openPhase = 'rejected'
		return
	}
	state.acceptedAt = state.handle
	state.d1State = 'live'
	state.activeDb = 'd1'
	state.openPhase = 'connected'
}

export function replaceWithD2(): void {
	if (state.openPhase !== 'connected' || state.activeDb !== 'd1' || state.d2State !== 'none') {
		return
	}
	state.d1State = 'closed'
	state.activeDb = 'none'
	state.d2State = 'opening'
	state.openPhase = 'replace'
}

export function finishReplace(): void {
	if (state.openPhase !== 'replace') return
	if (state.handle === 'closed') {
		state.d2State = 'closed'
		state.openPhase = 'rejected'
		return
	}
	state.acceptedAt = state.handle
	state.d2State = 'live'
	state.activeDb = 'd2'
	state.openPhase = 'connected'
}

export function closeHandle(): void {
	if (state.handle === 'closed') return
	state.handle = 'closed'
	if (state.activeDb === 'd1') state.d1State = 'closed'
	if (state.activeDb === 'd2') state.d2State = 'closed'
	state.activeDb = 'none'
}

export function staleCloseD1(): void {
	if (state.d1State !== 'live' && state.d1State !== 'closed') return
	if (state.activeDb !== 'd1') return
	state.activeDb = 'none'
	state.d1State = 'closed'
}

export function noOpenAfterClose(): boolean {
	return state.acceptedAt !== 'closed'
}

export function noOrphanedNativeOnClose(): boolean {
	return state.openPhase !== 'rejected' || state.d1State !== 'opening'
}

export function staleClosePreservesNewerDb(): boolean {
	return state.d2State !== 'live' || state.activeDb === 'd2'
}
