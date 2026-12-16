ALTER TABLE `credit_transactions` ADD `idempotency_key` text;--> statement-breakpoint
CREATE UNIQUE INDEX `credit_transactions_idempotency_key_unique` ON `credit_transactions` (`idempotency_key`);--> statement-breakpoint
ALTER TABLE `subscriptions` ADD `last_stripe_event_created` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `webhook_events` ADD `stripe_created_at` integer;--> statement-breakpoint
ALTER TABLE `webhook_events` ADD `status` text DEFAULT 'received' NOT NULL;--> statement-breakpoint
ALTER TABLE `webhook_events` ADD `attempts` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `webhook_events` ADD `last_error` text;--> statement-breakpoint
ALTER TABLE `webhook_events` ADD `processed_at` integer;