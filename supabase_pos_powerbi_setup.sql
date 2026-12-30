-- ============================================================================
-- Al-Medix Pharmacy Portal: Unified Walk-In POS + Power BI Reporting Setup
-- Run this once in your Supabase Dashboard -> SQL Editor.
-- ============================================================================

-- 1. Add unified sales-channel & counter-staff columns to `orders`
ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS sales_channel TEXT DEFAULT 'online',
  ADD COLUMN IF NOT EXISTS sold_by_name TEXT,
  ADD COLUMN IF NOT EXISTS pos_reference TEXT;

-- Backfill existing rows cleanly
UPDATE orders
SET sales_channel = 'online'
WHERE sales_channel IS NULL;

-- Allow deleting drugs without losing historical order_line_items
ALTER TABLE order_line_items ALTER COLUMN drug_id DROP NOT NULL;
ALTER TABLE order_line_items DROP CONSTRAINT IF EXISTS order_line_items_drug_id_fkey;
ALTER TABLE order_line_items
  ADD CONSTRAINT order_line_items_drug_id_fkey
  FOREIGN KEY (drug_id) REFERENCES drugs(drug_id) ON DELETE SET NULL;

-- ============================================================================
-- 2. Power BI Reporting Views (Connect Power BI directly to these views!)
-- ============================================================================

-- A. Line-item sales & profit view (Online + In-Store POS combined)
CREATE OR REPLACE VIEW vw_powerbi_sales_lines AS
SELECT
  o.order_id,
  o.order_number,
  o.order_date::timestamptz AS order_timestamp,
  (o.order_date::timestamptz)::date AS sale_date,
  COALESCE(o.sales_channel, 'online') AS sales_channel,
  o.payment_method,
  o.payment_status,
  o.order_status,
  o.delivery_city,
  o.sold_by_name,
  o.pos_reference,
  li.line_item_id,
  li.drug_id,
  COALESCE(d.sku, '') AS sku,
  li.drug_name,
  COALESCE(d.category, 'Uncategorized') AS category,
  COALESCE(d.dosage_form, '') AS dosage_form,
  li.quantity,
  li.unit_price,
  COALESCE(d.cost_price, 0) AS unit_cost_price,
  li.line_total,
  (li.line_total - (COALESCE(d.cost_price, 0) * li.quantity)) AS estimated_gross_profit
FROM order_line_items li
JOIN orders o ON o.order_id = li.order_id
LEFT JOIN drugs d ON d.drug_id = li.drug_id;

-- B. Order-level summary view (Great for Cash vs POS Machine vs Paystack reconciliation)
CREATE OR REPLACE VIEW vw_powerbi_orders_summary AS
SELECT
  o.order_id,
  o.order_number,
  o.order_date::timestamptz AS order_timestamp,
  (o.order_date::timestamptz)::date AS sale_date,
  COALESCE(o.sales_channel, 'online') AS sales_channel,
  o.payment_method,
  o.payment_status,
  o.order_status,
  o.customer_name,
  o.delivery_city,
  o.subtotal,
  o.delivery_fee,
  o.total_amount,
  o.sold_by_name,
  o.pos_reference
FROM orders o;

-- C. Live Inventory Valuation & Expiry Risk view
CREATE OR REPLACE VIEW vw_powerbi_inventory_health AS
SELECT
  d.drug_id,
  d.sku,
  d.name,
  d.generic_name,
  d.category,
  d.dosage_form,
  d.stock_level,
  d.min_stock_level,
  d.max_stock_level,
  CASE
    WHEN d.stock_level <= 0 THEN 'Out of Stock'
    WHEN d.stock_level <= d.min_stock_level THEN 'Low Stock'
    ELSE 'Healthy'
  END AS stock_status,
  d.cost_price,
  d.selling_price,
  (d.stock_level * d.cost_price) AS stock_value_at_cost,
  (d.stock_level * d.selling_price) AS stock_value_at_retail,
  d.expiry_date::date AS expiry_date,
  (d.expiry_date::date - CURRENT_DATE) AS days_until_expiry,
  s.name AS supplier_name
FROM drugs d
LEFT JOIN suppliers s ON s.supplier_id = d.supplier_id;

-- ============================================================================
-- 3. Optional: Read-Only PostgreSQL User for Power BI
-- Replace 'YOUR_STRONG_PASSWORD_HERE' before running if you want a dedicated
-- read-only login for Power BI Desktop / Power BI Service.
-- ============================================================================
/*
CREATE USER powerbi_reader WITH PASSWORD 'YOUR_STRONG_PASSWORD_HERE';
GRANT USAGE ON SCHEMA public TO powerbi_reader;
GRANT SELECT ON vw_powerbi_sales_lines, vw_powerbi_orders_summary, vw_powerbi_inventory_health TO powerbi_reader;
*/
