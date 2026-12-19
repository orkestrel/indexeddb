// Traces: src/browser/IndexedDBDatabase.ts:278-367
// Traces: src/browser/IndexedDBDatabase.ts:427-435

interface UpgradeSettlementState {
	upgrade: 'idle' | 'running' | 'failed' | 'done'
	native: 'pending' | 'success' | 'error'
	outcome: 'pending' | 'resolved' | 'rejected'
	resolvedAtUpgrade: 'none' | 'idle' | 'running' | 'failed' | 'done'
	nativeClosed: boolean
}

const state: UpgradeSettlementState = {
	upgrade: 'idle',
	native: 'pending',
	outcome: 'pending',
	resolvedAtUpgrade: 'none',
	nativeClosed: false,
}

export function startUpgrade(): void {
	if (state.upgrade !== 'idle' || state.native !== 'pending') return
	state.upgrade = 'running'
}

export function finishUpgradeOk(): void {
	if (state.upgrade !== 'running') return
	state.upgrade = 'done'
}

export function finishUpgradeFail(): void {
	if (state.upgrade !== 'running') return
	state.upgrade = 'failed'
}

export function nativeSuccess(): void {
	if (state.native !== 'pending') return
	state.native = 'success'
	if (state.upgrade === 'running') return
	if (state.upgrade === 'failed') {
		state.nativeClosed = true
		state.outcome = 'rejected'
		return
	}
	state.resolvedAtUpgrade = state.upgrade
	state.outcome = 'resolved'
}

export function settleDeferredSuccess(): void {
	if (state.native !== 'success' || state.outcome !== 'pending') return
	if (state.upgrade === 'running') return
	if (state.upgrade === 'failed') {
		state.nativeClosed = true
		state.outcome = 'rejected'
		return
	}
	state.resolvedAtUpgrade = state.upgrade
	state.outcome = 'resolved'
}

export function nativeError(): void {
	if (state.native !== 'pending') return
	state.native = 'error'
	state.outcome = 'rejected'
}

export function noResolveBeforeUpgradeSettles(): boolean {
	return state.resolvedAtUpgrade !== 'running'
}

export function noOpenOnFailedUpgrade(): boolean {
	return state.resolvedAtUpgrade !== 'failed'
}

export function noLeakedNativeOnLateFailure(): boolean {
	return state.outcome !== 'rejected' || state.native !== 'success' || state.nativeClosed
}
