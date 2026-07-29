export interface Job {
  id: string;
  command: string;
  state: string;
  attempts: number;
  max_retries: number;
  backoff_base: number;
  next_run_at: string | null;
  claimed_by: number | null;
  created_at: string;
  updated_at: string;
}
