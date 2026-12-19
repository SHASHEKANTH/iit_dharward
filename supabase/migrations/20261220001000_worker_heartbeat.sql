-- HI Skill · migration 11 · worker heartbeat
-- A long AI call can take minutes. The worker calls this every minute so the
-- task isn't mistaken for one whose worker died (requeued after 5 minutes).
-- Tested by supabase/tests/rls_task_queue.sql.

create function public.worker_heartbeat(p_task uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  update public.ai_tasks set heartbeat_at = now() where id = p_task and status = 'processing';
  if not found then
    raise exception 'Task is not running';
  end if;
end;
$$;
revoke all on function public.worker_heartbeat(uuid) from public, anon, authenticated;
grant execute on function public.worker_heartbeat(uuid) to service_role;
