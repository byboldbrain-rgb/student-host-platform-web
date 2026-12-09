begin;
-- SELECT FOR UPDATE requires UPDATE privilege on at least one column.
-- Grant only to the existing trusted server role, not browser roles.
grant update(amount) on now.pending_order_invoices to service_role;
commit;