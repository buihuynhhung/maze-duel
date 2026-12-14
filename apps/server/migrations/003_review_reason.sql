ALTER TABLE matches ADD COLUMN review_reason TEXT CHECK(review_reason IN ('draws','disconnect'));
UPDATE matches SET review_reason='draws' WHERE status='review';
