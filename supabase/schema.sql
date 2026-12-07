-- Users/Employees table
CREATE TABLE employees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name VARCHAR(100) NOT NULL,
  phone VARCHAR(20),
  email VARCHAR(100) UNIQUE,
  role VARCHAR(20) NOT NULL DEFAULT 'manager',
  monthly_salary DECIMAL(12,2) DEFAULT 0,
  hire_date DATE,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMP DEFAULT NOW()
);

-- Clients table
CREATE TABLE clients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  type VARCHAR(20) DEFAULT 'individual',
  first_name VARCHAR(100),
  last_name VARCHAR(100),
  company_name VARCHAR(200),
  position VARCHAR(100),
  phone_primary VARCHAR(20) NOT NULL,
  phone_secondary VARCHAR(20),
  email VARCHAR(100),
  telegram_username VARCHAR(100),
  address TEXT,
  birthday DATE,
  source VARCHAR(50),
  notes TEXT,
  total_orders INT DEFAULT 0,
  total_spent DECIMAL(14,2) DEFAULT 0,
  last_order_date DATE,
  status VARCHAR(20) DEFAULT 'active',
  assigned_manager_id UUID REFERENCES employees(id),
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

-- Order counter for atomic sequential numbering
CREATE TABLE IF NOT EXISTS order_counters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  next_number INT NOT NULL DEFAULT 1
);
INSERT INTO order_counters (id, next_number)
SELECT gen_random_uuid(), 1
WHERE NOT EXISTS (SELECT 1 FROM order_counters);

-- Atomic function to get next order number
CREATE OR REPLACE FUNCTION get_next_order_number()
RETURNS TEXT
LANGUAGE plpgsql
AS $$
DECLARE
  next_num INT;
BEGIN
  UPDATE order_counters
  SET next_number = next_number + 1
  RETURNING next_number - 1 INTO next_num;

  RETURN 'ORD-' || LPAD(next_num::TEXT, 3, '0');
END;
$$;

-- Orders table
CREATE TABLE orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number VARCHAR(20) UNIQUE NOT NULL,
  order_name VARCHAR(200),
  hashtags TEXT[],
  client_id UUID REFERENCES clients(id),
  manager_id UUID REFERENCES employees(id),
  designer_id UUID REFERENCES employees(id),
  status VARCHAR(20) DEFAULT 'new',
  description TEXT,
  quantity INT,
  deadline DATE,
  is_urgent BOOLEAN DEFAULT false,
  delivery_type VARCHAR(30),
  delivery_address TEXT,
  delivery_cost DECIMAL(10,2) DEFAULT 0,
  total_amount DECIMAL(14,2) DEFAULT 0,
  prepayment_amount DECIMAL(14,2) DEFAULT 0,
  prepayment_paid BOOLEAN DEFAULT false,
  remaining_amount DECIMAL(14,2) DEFAULT 0,
  remaining_paid BOOLEAN DEFAULT false,
  payment_method VARCHAR(20),
  internal_notes TEXT,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

-- Order items
CREATE TABLE order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID REFERENCES orders(id) ON DELETE CASCADE,
  name VARCHAR(200) NOT NULL,
  quantity INT DEFAULT 1,
  unit_price DECIMAL(10,2) DEFAULT 0,
  total_price DECIMAL(10,2) DEFAULT 0,
  notes TEXT
);

-- Order status history
CREATE TABLE order_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID REFERENCES orders(id) ON DELETE CASCADE,
  from_status VARCHAR(20),
  to_status VARCHAR(20),
  changed_by UUID REFERENCES employees(id),
  comment TEXT,
  created_at TIMESTAMP DEFAULT NOW()
);

-- Attendance
CREATE TABLE attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID REFERENCES employees(id),
  date DATE NOT NULL,
  status VARCHAR(20) DEFAULT 'present',
  note TEXT,
  marked_by UUID REFERENCES employees(id),
  created_at TIMESTAMP DEFAULT NOW(),
  UNIQUE(employee_id, date)
);

-- Salary records
CREATE TABLE salary_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID REFERENCES employees(id),
  year INT NOT NULL,
  month INT NOT NULL,
  working_days_total INT DEFAULT 0,
  days_present INT DEFAULT 0,
  days_absent INT DEFAULT 0,
  base_salary DECIMAL(12,2) DEFAULT 0,
  calculated_salary DECIMAL(12,2) DEFAULT 0,
  deductions DECIMAL(12,2) DEFAULT 0,
  bonus DECIMAL(12,2) DEFAULT 0,
  final_salary DECIMAL(12,2) DEFAULT 0,
  is_paid BOOLEAN DEFAULT false,
  paid_at TIMESTAMP,
  notes TEXT,
  created_by UUID REFERENCES employees(id),
  created_at TIMESTAMP DEFAULT NOW(),
  UNIQUE(employee_id, year, month)
);

-- Payments
CREATE TABLE payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID REFERENCES orders(id),
  type VARCHAR(20),
  amount DECIMAL(14,2),
  method VARCHAR(20),
  reference_no VARCHAR(100),
  notes TEXT,
  created_at TIMESTAMP DEFAULT NOW()
);

-- Expenses
CREATE TABLE expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category VARCHAR(50),
  amount DECIMAL(14,2),
  description TEXT,
  date DATE,
  added_by UUID REFERENCES employees(id),
  created_at TIMESTAMP DEFAULT NOW()
);

-- Client reminders
CREATE TABLE client_reminders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID REFERENCES clients(id),
  type VARCHAR(30),
  message TEXT,
  is_sent BOOLEAN DEFAULT false,
  scheduled_at TIMESTAMP,
  sent_at TIMESTAMP,
  created_at TIMESTAMP DEFAULT NOW()
);

-- Insert some seed data for testing:
INSERT INTO employees (full_name, phone, role, monthly_salary, hire_date) VALUES
('Abdullayev Jasur', '+998901234567', 'admin', 5000000, '2022-01-15'),
('Karimova Malika', '+998901234568', 'manager', 3500000, '2022-03-01'),
('Toshmatov Sardor', '+998901234569', 'designer', 4000000, '2022-06-15'),
('Nazarova Dilnoza', '+998901234570', 'operator', 3000000, '2023-01-10');

INSERT INTO clients (type, first_name, last_name, company_name, phone_primary, email, status, total_orders, total_spent) VALUES
('company', 'Bobur', 'Yusupov', 'Yunusobod Savdo', '+998901111111', 'bobur@example.com', 'vip', 12, 45000000),
('individual', 'Nilufar', 'Rahimova', NULL, '+998902222222', NULL, 'active', 3, 8500000),
('company', 'Timur', 'Hasanov', 'Grand Market', '+998903333333', 'timur@example.com', 'active', 7, 22000000);

-- Agency settings (printer counts, global config)
CREATE TABLE IF NOT EXISTS agency_settings (
  id INT PRIMARY KEY DEFAULT 1,
  cover_printer_count INT NOT NULL DEFAULT 3,
  inner_printer_count INT NOT NULL DEFAULT 8,
  updated_at TIMESTAMP DEFAULT NOW()
);

-- Insert default row if not exists
INSERT INTO agency_settings (id, cover_printer_count, inner_printer_count)
VALUES (1, 3, 8)
ON CONFLICT (id) DO NOTHING;
