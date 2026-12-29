ALTER TABLE "share_item" ADD COLUMN "name" text;--> statement-breakpoint
ALTER TABLE "share_item" ADD COLUMN "path" text DEFAULT '' NOT NULL;--> statement-breakpoint
-- Existing shares keep what their public page shows today. Files in the bin are hidden there now
-- and would reappear, since a share no longer looks at the bin, so they leave the share.
WITH RECURSIVE "binned" AS (
	SELECT "id" FROM "folder" WHERE "deleted_at" IS NOT NULL
	UNION
	SELECT "child"."id" FROM "folder" "child" JOIN "binned" ON "child"."parent_id" = "binned"."id"
)
DELETE FROM "share_item" USING "file"
WHERE "file"."id" = "share_item"."file_id"
	AND ("file"."deleted_at" IS NOT NULL OR "file"."folder_id" IN (SELECT "id" FROM "binned"));--> statement-breakpoint
UPDATE "share_item" SET "name" = "file"."name" FROM "file" WHERE "file"."id" = "share_item"."file_id";--> statement-breakpoint
ALTER TABLE "share_item" ALTER COLUMN "name" SET NOT NULL;--> statement-breakpoint
-- Subfolders are relative to the shared folder or, for other listings, to the deepest folder all
-- files have in common. A file outside that folder goes to the top level, so no private folder
-- is named.
WITH RECURSIVE "tree" AS (
	SELECT "id", ARRAY["id"] AS "ids", ARRAY["name"] AS "names" FROM "folder" WHERE "parent_id" IS NULL
	UNION ALL
	SELECT "child"."id", "tree"."ids" || "child"."id", "tree"."names" || "child"."name"
	FROM "folder" "child" JOIN "tree" ON "child"."parent_id" = "tree"."id"
), "item" AS (
	SELECT "share_item"."share_id", "share_item"."file_id", "share"."root_folder_id", "tree"."ids", "tree"."names",
		count(*) OVER (PARTITION BY "share_item"."share_id") AS "total"
	FROM "share_item"
	JOIN "share" ON "share"."id" = "share_item"."share_id"
	JOIN "file" ON "file"."id" = "share_item"."file_id"
	JOIN "tree" ON "tree"."id" = "file"."folder_id"
	WHERE "share"."kind" = 'listing'
), "level" AS (
	SELECT "item"."share_id", "step"."depth"
	FROM "item", unnest("item"."ids") WITH ORDINALITY AS "step"("id", "depth")
	GROUP BY "item"."share_id", "step"."depth", "item"."total"
	HAVING count(*) = "item"."total" AND count(DISTINCT "step"."id") = 1
), "common" AS (
	SELECT "share_id", max("depth") AS "depth" FROM "level" GROUP BY "share_id"
), "based" AS (
	SELECT "item".*,
		CASE WHEN "item"."root_folder_id" IS NOT NULL
			THEN array_position("item"."ids", "item"."root_folder_id")
			ELSE "common"."depth"
		END AS "base"
	FROM "item" LEFT JOIN "common" ON "common"."share_id" = "item"."share_id"
)
UPDATE "share_item" SET "path" = array_to_string("based"."names"["based"."base" + 1:], ' / ')
FROM "based"
WHERE "based"."share_id" = "share_item"."share_id"
	AND "based"."file_id" = "share_item"."file_id"
	AND "based"."base" IS NOT NULL;
