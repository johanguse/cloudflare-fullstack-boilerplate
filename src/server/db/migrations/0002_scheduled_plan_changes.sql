ALTER TABLE `subscriptions` ADD `scheduled_plan` text;--> statement-breakpoint
ALTER TABLE `subscriptions` ADD `scheduled_billing_cycle` text;--> statement-breakpoint
ALTER TABLE `subscriptions` ADD `scheduled_change_at` integer;--> statement-breakpoint
ALTER TABLE `subscriptions` ADD `stripe_schedule_id` text;