-- The all-departments login is now the clerk, who gathers details but does not approve.
UPDATE "staff_users" SET "name" = 'clerk test user' WHERE "email" = 'admin@oneinbox.test' AND "name" = 'admin test user';
