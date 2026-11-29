CREATE TABLE `instance_settings` (
	`id` integer PRIMARY KEY NOT NULL,
	`signup_open` integer NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT "instance_settings_singleton_check" CHECK("instance_settings"."id" = 1)
);
--> statement-breakpoint
ALTER TABLE `user` ADD `role` text DEFAULT 'user' NOT NULL;--> statement-breakpoint
UPDATE `user` SET `role` = 'admin' WHERE `id` = (SELECT `id` FROM `user` ORDER BY `created_at`, `id` LIMIT 1) AND NOT EXISTS (SELECT 1 FROM `user` WHERE `role` = 'admin');
