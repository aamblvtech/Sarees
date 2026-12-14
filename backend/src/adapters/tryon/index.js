import { GenlookTryOnAdapter } from './genlookAdapter.js';

let currentAdapter = null;

export function setTryOnAdapter(adapter) {
  currentAdapter = adapter;
}

export function getTryOnAdapter() {
  if (currentAdapter) {
    return currentAdapter;
  }

  console.log('[TryOn Adapter] Active provider: GenlookTryOnAdapter (Official Genlook Try-On API)');
  currentAdapter = new GenlookTryOnAdapter();
  return currentAdapter;
}

export async function getActiveProviderInfo() {
  const adapter = getTryOnAdapter();
  if (typeof adapter.getProviderInfo === 'function') {
    const info = adapter.getProviderInfo();
    // If adapter has async credit balance check
    if (typeof adapter.getCreditBalance === 'function' && info.available) {
      const credits = await adapter.getCreditBalance();
      if (credits !== null && credits !== undefined) {
        info.creditBalance = credits;
      }
    }
    return info;
  }
  return {
    provider: adapter.name,
    available: false,
    executionMode: 'unconfigured'
  };
}
