CREATE TABLE products (id TEXT PRIMARY KEY,name TEXT NOT NULL,size TEXT NOT NULL,category TEXT NOT NULL,price INTEGER NOT NULL CHECK(price>=1),mrp INTEGER NOT NULL CHECK(mrp>=price),tag TEXT NOT NULL,description TEXT NOT NULL,image TEXT NOT NULL,stock INTEGER NOT NULL CHECK(stock>=0),active INTEGER NOT NULL DEFAULT 1 CHECK(active IN(0,1)),created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE settings (key TEXT PRIMARY KEY,value TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE coupons (code TEXT PRIMARY KEY,discount INTEGER NOT NULL CHECK(discount>0),minimum INTEGER NOT NULL CHECK(minimum>=0),active INTEGER NOT NULL CHECK(active IN(0,1)));
--> statement-breakpoint
CREATE TABLE customers (id TEXT PRIMARY KEY,name TEXT NOT NULL,email TEXT NOT NULL,created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE orders (id TEXT PRIMARY KEY,customer_id TEXT NOT NULL REFERENCES customers(id),request_id TEXT NOT NULL,name TEXT NOT NULL,phone TEXT NOT NULL,address TEXT NOT NULL,city TEXT NOT NULL,pin TEXT NOT NULL,status TEXT NOT NULL CHECK(status IN('Placed','Confirmed','Packed','Out for delivery','Delivered','Cancelled')),subtotal INTEGER NOT NULL,delivery INTEGER NOT NULL,discount INTEGER NOT NULL,total INTEGER NOT NULL,coupon TEXT NOT NULL,payment TEXT NOT NULL,created_at TEXT NOT NULL,updated_at TEXT NOT NULL,UNIQUE(customer_id,request_id));
--> statement-breakpoint
CREATE TABLE order_items (order_id TEXT NOT NULL REFERENCES orders(id),product_id TEXT NOT NULL REFERENCES products(id),name TEXT NOT NULL,size TEXT NOT NULL,unit_price INTEGER NOT NULL,quantity INTEGER NOT NULL CHECK(quantity BETWEEN 1 AND 10),PRIMARY KEY(order_id,product_id));
--> statement-breakpoint
CREATE TABLE order_events (id INTEGER PRIMARY KEY AUTOINCREMENT,order_id TEXT NOT NULL REFERENCES orders(id),status TEXT NOT NULL,created_at TEXT NOT NULL,actor TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE inventory_events (id INTEGER PRIMARY KEY AUTOINCREMENT,product_id TEXT NOT NULL REFERENCES products(id),change INTEGER NOT NULL,reason TEXT NOT NULL,order_id TEXT,created_at TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE audit (id INTEGER PRIMARY KEY AUTOINCREMENT,action TEXT NOT NULL,entity TEXT NOT NULL,actor TEXT NOT NULL,created_at TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE login_limit (user_id TEXT PRIMARY KEY, attempts INTEGER NOT NULL, since INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX orders_customer_idx ON orders(customer_id,created_at);
--> statement-breakpoint
CREATE INDEX orders_status_idx ON orders(status,created_at);
--> statement-breakpoint
CREATE TRIGGER reserve_stock BEFORE INSERT ON order_items BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM products WHERE id=NEW.product_id AND active=1 AND stock>=NEW.quantity AND price=NEW.unit_price) THEN RAISE(ABORT,'Stock or price changed') END;
 UPDATE products SET stock=stock-NEW.quantity WHERE id=NEW.product_id;
 INSERT INTO inventory_events(product_id,change,reason,order_id,created_at) VALUES(NEW.product_id,-NEW.quantity,'Order placed',NEW.order_id,strftime('%Y-%m-%dT%H:%M:%fZ','now'));
END;
--> statement-breakpoint
CREATE TRIGGER release_stock AFTER UPDATE OF status ON orders WHEN NEW.status='Cancelled' AND OLD.status!='Cancelled' BEGIN
 UPDATE products SET stock=stock+(SELECT quantity FROM order_items WHERE order_id=NEW.id AND product_id=products.id) WHERE id IN (SELECT product_id FROM order_items WHERE order_id=NEW.id);
 INSERT INTO inventory_events(product_id,change,reason,order_id,created_at) SELECT product_id,quantity,'Order cancelled',NEW.id,strftime('%Y-%m-%dT%H:%M:%fZ','now') FROM order_items WHERE order_id=NEW.id;
END;
--> statement-breakpoint
CREATE TRIGGER validate_transition BEFORE UPDATE OF status ON orders WHEN NEW.status!=OLD.status BEGIN
 SELECT CASE WHEN NOT ((OLD.status='Placed' AND NEW.status IN('Confirmed','Cancelled')) OR (OLD.status='Confirmed' AND NEW.status IN('Packed','Cancelled')) OR (OLD.status='Packed' AND NEW.status IN('Out for delivery','Cancelled')) OR (OLD.status='Out for delivery' AND NEW.status='Delivered')) THEN RAISE(ABORT,'Invalid status transition') END;
END;
