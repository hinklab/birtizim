# BookFactory - Educational & Printing Management System

BookFactory is a comprehensive management system for educational and printing agencies in Uzbekistan. Built with Next.js 14, TypeScript, Tailwind CSS, and Supabase.

## Features

- **Dashboard**: Real-time statistics, revenue charts, and recent orders
- **Client Management**: Track individual and company clients
- **Order Management**: Kanban board for order workflow tracking
- **Employee Management**: Staff records and attendance tracking
- **Salary Management**: Automated salary calculations
- **Finance**: Payment tracking and expense management
- **Reports**: Business analytics and reporting

## Tech Stack

- **Framework**: Next.js 14 (App Router)
- **Language**: TypeScript
- **Styling**: Tailwind CSS
- **UI Components**: shadcn/ui
- **Database**: Supabase (PostgreSQL)
- **Authentication**: Supabase Auth
- **Charts**: Recharts
- **PDF Generation**: jsPDF
- **Excel Export**: xlsx

## Getting Started

### Prerequisites

- Node.js 18+ 
- npm/yarn/pnpm
- Supabase account

### Installation

1. Clone the repository:
```bash
git clone <repository-url>
cd bookfactory
```

2. Install dependencies:
```bash
npm install
```

3. Set up environment variables:
```bash
cp .env.example .env.local
```

4. Add your Supabase credentials to `.env.local`:
```
NEXT_PUBLIC_SUPABASE_URL=your_supabase_url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
```

5. Run the database migrations in Supabase SQL Editor using `supabase/schema.sql`

6. Start the development server:
```bash
npm run dev
```

7. Open [http://localhost:3000](http://localhost:3000) in your browser

## Project Structure

```
bookfactory/
├── app/
│   ├── (auth)/           # Auth routes (login)
│   ├── (dashboard)/      # Dashboard routes
│   │   ├── dashboard/    # Main dashboard
│   │   ├── clients/      # Client management
│   │   ├── orders/       # Order management
│   │   ├── employees/    # Employee management
│   │   ├── attendance/   # Attendance tracking
│   │   ├── salary/       # Salary management
│   │   ├── finance/      # Financial reports
│   │   └── reports/      # Business reports
│   ├── layout.tsx        # Root layout
│   └── page.tsx          # Root page (redirects to dashboard)
├── components/
│   ├── layout/           # Layout components (Sidebar, Header)
│   ├── clients/          # Client components
│   ├── orders/           # Order components
│   ├── employees/        # Employee components
│   ├── finance/          # Finance components
│   └── dashboard/        # Dashboard components
├── lib/
│   ├── supabase/         # Supabase clients
│   ├── types/            # TypeScript types
│   └── utils/            # Utility functions
├── supabase/
│   └── schema.sql        # Database schema
└── .env.example          # Environment variables template
```

## Database Schema

The system includes tables for:
- `employees` - Staff records
- `clients` - Customer records
- `orders` - Order management
- `order_items` - Order line items
- `order_history` - Status change history
- `attendance` - Daily attendance records
- `salary_records` - Monthly salary calculations
- `payments` - Payment transactions
- `expenses` - Business expenses

## Development

### Running in development mode
```bash
npm run dev
```

### Building for production
```bash
npm run build
```

### Running production build
```bash
npm start
```

## License

This project is private and proprietary.
