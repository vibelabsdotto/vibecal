ALTER TABLE `bookings` ADD `google_sync_pending` integer DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX `bookings_user_created_idx` ON `bookings` (`user_id`,`created_at`);