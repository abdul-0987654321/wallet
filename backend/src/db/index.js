import { SupabaseRepository } from './supabase.js';
import { LocalStoreRepository } from './localStore.js';

/**
 * Instantiate the active persistence repository (Supabase when configured, otherwise local JSON).
 */
export function createRepository(config) {
  if (config.useSupabase) {
    return new SupabaseRepository(config.supabaseUrl, config.supabaseKey);
  }
  return new LocalStoreRepository(config.localDataFile);
}
