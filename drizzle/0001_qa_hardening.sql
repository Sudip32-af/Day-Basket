CREATE TABLE IF NOT EXISTS admin_sessions (token_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL,expires_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS admin_sessions_expiry_idx ON admin_sessions(expires_at);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS validate_order_totals BEFORE INSERT ON orders BEGIN
 SELECT CASE WHEN NEW.delivery != CASE WHEN NEW.subtotal >= CAST((SELECT value FROM settings WHERE key='free_delivery_min') AS INTEGER) THEN 0 ELSE CAST((SELECT value FROM settings WHERE key='delivery_fee') AS INTEGER) END THEN RAISE(ABORT,'Delivery fee changed') END;
 SELECT CASE WHEN NEW.coupon!='' AND NOT EXISTS (SELECT 1 FROM coupons WHERE code=NEW.coupon AND active=1 AND minimum<=NEW.subtotal AND MIN(discount,NEW.subtotal)=NEW.discount) THEN RAISE(ABORT,'Coupon changed') END;
 SELECT CASE WHEN NEW.total != NEW.subtotal+NEW.delivery-NEW.discount OR (NEW.coupon='' AND NEW.discount!=0) THEN RAISE(ABORT,'Invalid order total') END;
END;
