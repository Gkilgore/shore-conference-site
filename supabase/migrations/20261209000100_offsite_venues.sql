-- Lets a school mark one of its venues as off-site, such as a pool or bowling alley it uses for home meets.
-- Choosing an off-site venue for a home game opens the bus fields in the game editor.
-- The table's existing grants and row rules (each school edits only its own venues) cover the new column.
-- Apply to the test project first; never to the live project without Greg.
alter table public.school_venues add column if not exists needs_bus boolean not null default false;
