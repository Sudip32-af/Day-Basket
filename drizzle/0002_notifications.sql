CREATE TABLE notifications (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 audience TEXT NOT NULL CHECK(audience IN('customer','admin')),
 recipient TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN('order','stock')),
 title TEXT NOT NULL,
 message TEXT NOT NULL,
 order_id TEXT REFERENCES orders(id),
 product_id TEXT REFERENCES products(id),
 created_at TEXT NOT NULL,
 read_at TEXT,
 CHECK((audience='admin' AND recipient='') OR (audience='customer' AND recipient!=''))
);
--> statement-breakpoint
CREATE INDEX notification_scope_idx ON notifications(audience,recipient,id DESC);
--> statement-breakpoint
CREATE INDEX notification_unread_idx ON notifications(audience,recipient,read_at);
--> statement-breakpoint
CREATE TRIGGER notify_order_event AFTER INSERT ON order_events BEGIN
 INSERT INTO notifications(audience,recipient,kind,title,message,order_id,created_at)
 SELECT 'customer',customer_id,'order',CASE NEW.status WHEN 'Placed' THEN 'Order placed' WHEN 'Cancelled' THEN 'Order cancelled' WHEN 'Delivered' THEN 'Order delivered' ELSE 'Order update' END,
 'Order '||NEW.order_id||' is '||lower(NEW.status)||'.',NEW.order_id,NEW.created_at FROM orders WHERE id=NEW.order_id;
 INSERT INTO notifications(audience,recipient,kind,title,message,order_id,created_at)
 SELECT 'admin','','order',CASE NEW.status WHEN 'Placed' THEN 'New order' ELSE 'Order cancelled' END,
 'Order '||NEW.order_id||' is '||lower(NEW.status)||'.',NEW.order_id,NEW.created_at WHERE NEW.status IN('Placed','Cancelled');
END;
--> statement-breakpoint
CREATE TRIGGER notify_low_stock_update AFTER UPDATE OF stock,active ON products
WHEN NEW.active=1 AND ((NEW.stock<=10 AND (OLD.stock>10 OR OLD.active=0)) OR (NEW.stock=0 AND OLD.stock>0)) BEGIN
 INSERT INTO notifications(audience,recipient,kind,title,message,product_id,created_at)
 VALUES('admin','','stock',CASE WHEN NEW.stock=0 THEN 'Out of stock' ELSE 'Low stock' END,NEW.name||': '||NEW.stock||' units available.',NEW.id,strftime('%Y-%m-%dT%H:%M:%fZ','now'));
END;
--> statement-breakpoint
CREATE TRIGGER notify_low_stock_insert AFTER INSERT ON products WHEN NEW.active=1 AND NEW.stock<=10 BEGIN
 INSERT INTO notifications(audience,recipient,kind,title,message,product_id,created_at)
 VALUES('admin','','stock',CASE WHEN NEW.stock=0 THEN 'Out of stock' ELSE 'Low stock' END,NEW.name||': '||NEW.stock||' units available.',NEW.id,strftime('%Y-%m-%dT%H:%M:%fZ','now'));
END;
