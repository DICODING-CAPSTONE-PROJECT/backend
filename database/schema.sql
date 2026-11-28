CREATE TABLE users (
    id VARCHAR(50) PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    email VARCHAR(100) UNIQUE NOT NULL,
    password TEXT NOT NULL,
    role VARCHAR(20) NOT NULL DEFAULT 'admin'
        CHECK (role IN ('admin', 'superadmin')),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE products (
    id VARCHAR(50) PRIMARY KEY,
    sku VARCHAR(50) UNIQUE,
    name VARCHAR(150) NOT NULL,
    category VARCHAR(50),
    occasion VARCHAR(100),
    price INT NOT NULL CHECK (price >= 0),
    stock INT NOT NULL DEFAULT 0 CHECK (stock >= 0),
    stock_status VARCHAR(30) NOT NULL DEFAULT 'Available'
        CHECK (stock_status IN ('Available', 'Sold Out Today')),
    tags TEXT,
    description TEXT,
    image_url TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE orders (
    id VARCHAR(50) PRIMARY KEY,
    admin_id VARCHAR(50) REFERENCES users(id) ON DELETE SET NULL,
    customer_name VARCHAR(100),
    whatsapp VARCHAR(20),
    order_date DATE,
    date_quality VARCHAR(20) NOT NULL DEFAULT 'original'
        CHECK (date_quality IN ('original', 'inferred', 'not_recorded')),
    shipping_fee INT NOT NULL DEFAULT 0 CHECK (shipping_fee >= 0),
    total_price INT NOT NULL CHECK (total_price >= 0),
    status VARCHAR(30) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'paid', 'processing', 'completed', 'cancelled', 'unknown')),
    notes TEXT,

    data_source VARCHAR(50) NOT NULL DEFAULT 'web_order'
        CHECK (data_source IN ('historical_excel', 'pos_manual', 'web_order', 'whatsapp')),
    source_file VARCHAR(150),
    source_row_number INT CHECK (source_row_number IS NULL OR source_row_number > 0),
    is_historical BOOLEAN NOT NULL DEFAULT FALSE,
    imported_at TIMESTAMP,

    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT order_date_quality CHECK (
        (date_quality = 'not_recorded' AND order_date IS NULL)
        OR (date_quality IN ('original', 'inferred') AND order_date IS NOT NULL)
    )
);

CREATE TABLE order_items (
    id VARCHAR(50) PRIMARY KEY,
    order_id VARCHAR(50) NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    product_id VARCHAR(50) REFERENCES products(id) ON DELETE SET NULL,
    product_name_snapshot TEXT,
    quantity INT CHECK (quantity IS NULL OR quantity > 0),
    price_at_purchase INT NOT NULL CHECK (price_at_purchase >= 0)
);

CREATE TABLE events (
    id VARCHAR(50) PRIMARY KEY,
    title VARCHAR(150) NOT NULL,
    event_type VARCHAR(30) NOT NULL
        CHECK (event_type IN ('Bulanan', 'Harian')),
    event_date DATE NOT NULL,
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    quota_max INT NOT NULL CHECK (quota_max > 0),
    quota_filled INT NOT NULL DEFAULT 0 CHECK (quota_filled >= 0),
    price INT NOT NULL DEFAULT 0 CHECK (price >= 0),
    image_url TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE event_participants (
    id VARCHAR(50) PRIMARY KEY,
    event_id VARCHAR(50) NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    participant_name VARCHAR(100) NOT NULL,
    email VARCHAR(100) NOT NULL,
    whatsapp VARCHAR(20) NOT NULL,
    ticket_qty INT NOT NULL DEFAULT 1 CHECK (ticket_qty > 0),
    payment_status VARCHAR(20) NOT NULL DEFAULT 'Pending'
        CHECK (payment_status IN ('Paid', 'Pending', 'Failed')),
    registration_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE ai_chat_histories (
    id VARCHAR(50) PRIMARY KEY,
    session_id VARCHAR(100),
    user_prompt TEXT NOT NULL,
    ai_response TEXT NOT NULL,
    recommended_product_id VARCHAR(50) REFERENCES products(id) ON DELETE SET NULL,
    intent VARCHAR(50),
    intent_confidence REAL,
    is_out_of_context BOOLEAN NOT NULL DEFAULT FALSE,
    slots JSONB,
    missing_slots JSONB,
    needs_whatsapp_redirect BOOLEAN NOT NULL DEFAULT FALSE,
    turn_count INT NOT NULL DEFAULT 1,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);