import { queryerFor } from '../db/queryer';

export async function pingDatabase(): Promise<boolean> {
  try {
    await queryerFor().query('SELECT 1');
    return true;
  } catch {
    return false;
  }
}
