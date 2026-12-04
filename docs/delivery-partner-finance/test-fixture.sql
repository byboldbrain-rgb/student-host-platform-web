-- Disposable PostgreSQL fixture. NEVER run on production.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create schema now;
create table auth.users(id uuid primary key);
create table now.orders(id uuid primary key,order_code text not null,store_name_ar_snapshot text not null);
grant usage on schema now,auth to service_role;
grant select on now.orders to service_role;
insert into auth.users values ('00000000-0000-4000-8000-000000000001');
insert into now.orders values
('00000000-0000-4000-8000-000000000011','TEST-1','A'),
('00000000-0000-4000-8000-000000000012','TEST-2','B'),
('00000000-0000-4000-8000-000000000013','TEST-3','C'),
('00000000-0000-4000-8000-000000000014','TEST-4','D');
