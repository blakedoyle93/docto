-- Refunds as their own table, and the order total widened.
create table refunds (
  id uuid primary key,
  order_id uuid not null references orders (id),
  amount_cents int not null default 0,
  reason text,
  created_at timestamptz not null default now()
);

alter table orders alter column total type int;
alter table orders alter column status set not null;
alter table orders alter column status set default 'open';
alter table orders drop column legacy_flag;
alter table orders add column refunded_cents int not null default 0;
