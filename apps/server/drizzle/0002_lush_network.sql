ALTER TABLE `model_profiles` ADD `group_label` text DEFAULT 'Models' NOT NULL;--> statement-breakpoint
ALTER TABLE `model_profiles` ADD `meta` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `model_profiles` ADD `tag` text DEFAULT 'closed' NOT NULL;
