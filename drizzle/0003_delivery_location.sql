-- Existing orders retain their original address and amounts.
CREATE TABLE order_locations (
 order_id TEXT PRIMARY KEY REFERENCES orders(id),
 latitude REAL NOT NULL CHECK(latitude BETWEEN -85 AND 85),
 longitude REAL NOT NULL CHECK(longitude BETWEEN -180 AND 180),
 distance_km REAL CHECK(distance_km>=0),
 zone TEXT
);
--> statement-breakpoint
DROP TRIGGER validate_order_totals;
--> statement-breakpoint
CREATE TRIGGER validate_order_totals BEFORE INSERT ON orders BEGIN
 SELECT CASE WHEN NEW.subtotal >= CAST((SELECT value FROM settings WHERE key='free_delivery_min') AS INTEGER) AND NEW.delivery != 0 THEN RAISE(ABORT,'Delivery fee changed') END;
 SELECT CASE WHEN NEW.subtotal < CAST((SELECT value FROM settings WHERE key='free_delivery_min') AS INTEGER) AND (
  NEW.delivery < CAST((SELECT value FROM settings WHERE key='delivery_fee') AS INTEGER) OR
  (NEW.delivery != CAST((SELECT value FROM settings WHERE key='delivery_fee') AS INTEGER) AND NOT (
    COALESCE(json_extract((SELECT value FROM settings WHERE key='delivery_zone'),'$.enabled'),0)=1
    AND COALESCE(json_extract((SELECT value FROM settings WHERE key='delivery_zone'),'$.fee_per_km'),0)>0
  ))
 ) THEN RAISE(ABORT,'Delivery fee changed') END;
 SELECT CASE WHEN NEW.coupon!='' AND NOT EXISTS (SELECT 1 FROM coupons WHERE code=NEW.coupon AND active=1 AND minimum<=NEW.subtotal AND MIN(discount,NEW.subtotal)=NEW.discount) THEN RAISE(ABORT,'Coupon changed') END;
 SELECT CASE WHEN NEW.total != NEW.subtotal+NEW.delivery-NEW.discount OR (NEW.coupon='' AND NEW.discount!=0) THEN RAISE(ABORT,'Invalid order total') END;
END;
--> statement-breakpoint
CREATE TRIGGER validate_location_fee BEFORE INSERT ON order_locations
WHEN COALESCE(json_extract((SELECT value FROM settings WHERE key='delivery_zone'),'$.enabled'),0)=1
BEGIN
 SELECT CASE WHEN NEW.distance_km IS NULL OR NEW.zone!=json_extract((SELECT value FROM settings WHERE key='delivery_zone'),'$.name') THEN RAISE(ABORT,'Delivery zone changed') END;
 SELECT CASE WHEN EXISTS (SELECT 1 FROM orders o WHERE o.id=NEW.order_id AND o.subtotal < CAST((SELECT value FROM settings WHERE key='free_delivery_min') AS INTEGER) AND o.delivery != CAST((SELECT value FROM settings WHERE key='delivery_fee') AS INTEGER)+(CAST(ROUND(NEW.distance_km*100) AS INTEGER)*CAST(json_extract((SELECT value FROM settings WHERE key='delivery_zone'),'$.fee_per_km') AS INTEGER)+99)/100) THEN RAISE(ABORT,'Distance fee changed') END;
END;
