# Overview

PassTrack is a secure, mobile-first fitness class pass tracking application that helps users manage both prepaid class passes and usage-based activities with user authentication. The app supports two tracking modes: traditional class packs (countdown from total classes) and pay-per-use activities like golf simulator hours or court reservations. Users can track usage, monitor costs, check into classes, and manage their fitness spending across multiple studios. Built with a React frontend and Express backend with Google sign-in, hosted on Railway, it focuses on clean, accessible design patterns inspired by fitness apps like Nike Training Club and productivity tools like Linear.

## Recent Changes (November 2025)

**Usage-Based Tracking System**:
- Dual tracking modes: Class Packs (prepaid classes) and Pay Per Use (usage-based activities)
- Extended database schema with trackingType discriminator and optional usage fields (unitType, costPerUnit, membershipFee)
- New usageSessions table for logging individual usage sessions with decimal precision units
- Session logging UI with date picker, units input, and auto-calculated cost display
- Real-time usage analytics showing total spent, session count, and accumulated units
- Conditional PassCard rendering: progress bars for class packs, analytics for usage-based activities
- API endpoints: POST /api/usage-sessions for logging sessions, GET /api/class-passes/:passId/analytics for fetching totals

## Previous Changes (October 2025)

**Comprehensive Security Implementation**:
- Added OIDC login integration for user authentication (originally Replit Auth; replaced by Google OAuth in the Railway migration)
- All API endpoints now require authentication and filter data by user
- Landing page for logged-out users with login flow
- Logout functionality with secure session management
- Rate limiting on API endpoints (100 requests per 15 min, 5 login attempts per 15 min)
- Production security headers with Helmet
- CORS configuration for cross-origin security
- Input validation using Zod schemas for all create/update operations
- Database schema updated with users table and userId foreign key on class_passes

# User Preferences

Preferred communication style: Simple, everyday language.

# System Architecture

## Frontend Architecture
- **Framework**: React 18 with TypeScript using Vite as the build tool
- **UI Library**: Shadcn/ui component library with Radix UI primitives for accessibility
- **Styling**: Tailwind CSS with custom CSS variables for theme support
- **State Management**: TanStack Query for server state and React hooks for local state
- **Routing**: Wouter for lightweight client-side routing
- **Mobile-First Design**: Responsive layouts with touch-friendly interfaces and bottom navigation

## Backend Architecture
- **Runtime**: Node.js with Express.js server
- **Language**: TypeScript with ES modules
- **Authentication**: Google OAuth (OpenID Connect via openid-client + passport), restricted to the `ALLOWED_EMAILS` allowlist, with session-based authentication
- **Session Management**: PostgreSQL session store with connect-pg-simple
- **Security Middleware**: Helmet for security headers, CORS, rate limiting with express-rate-limit
- **API Design**: RESTful endpoints with `/api` prefix, all protected with authentication
- **Error Handling**: Centralized middleware for consistent error responses
- **Development**: Hot module replacement via Vite integration

## Data Layer
- **ORM**: Drizzle ORM for type-safe database operations
- **Database**: PostgreSQL (Railway) via the node-postgres (`pg`) driver
- **Schema**: Strongly typed with Zod validation schemas
- **Models**: 
  - Users (one row per login email; matched by email so ids survive provider changes)
  - Sessions (PostgreSQL session store)
  - Class passes with trackingType discriminator ('class_pack' | 'usage_based')
  - Usage sessions with doublePrecision units for decimal accuracy
  - All tables use UUID primary keys and userId foreign keys for isolation
- **Storage Interface**: Abstract storage layer for CRUD operations with user-scoped data access
- **Input Validation**: All API mutations validated with Zod schemas (insertClassPassSchema, updateClassPassSchema, insertUsageSessionSchema)

## Design System
- **Theme**: Light/dark mode support with CSS custom properties
- **Typography**: Inter font family from Google Fonts
- **Color Palette**: Teal primary colors with semantic variants for status indication
- **Components**: Consistent spacing with Tailwind's 4-8 unit system
- **Accessibility**: ARIA labels, keyboard navigation, and screen reader support

## Application Features
- **User Authentication**: Secure login with Google, limited to allowlisted emails
- **Landing Page**: Welcome screen for logged-out users with app features and login options
- **Dual Tracking Modes**:
  - **Class Packs**: Traditional prepaid class passes with countdown tracking (e.g., 10 yoga classes)
  - **Pay Per Use**: Usage-based activities with cost-per-unit tracking (e.g., $50/hour for golf simulator)
- **Pass Management**: Create, view, and track both class packs and usage-based activities (per-user isolation)
- **Session Logging**: Log usage sessions for pay-per-use activities with date, units, and notes
- **Usage Analytics**: 
  - Pie chart visualization showing class usage by studio
  - Real-time cost tracking for usage-based activities (total spent, sessions, accumulated units)
- **Check-in System**: Record class attendance and update remaining counts for class packs
- **Status Indicators**: Visual feedback for active, expiring, and expired passes
- **Archive System**: Archive passes no longer needed to keep dashboard clean and focused
- **Pass Extensions**: Add additional classes and cost to existing class packs
- **Dated Visits**: Every class pack check-in is stored in `check_ins` with its day. Visits from before that table existed show as "date not recorded"
- **Dated Payments**: Every purchase, extension and membership renewal is stored in `payments` with the day it was paid; a pass's `cost` is their total
- **Spending View**: Totals by calendar year or by season, per activity, with the payments and sessions behind them. Money counts on the day it was paid. The calculation is in `shared/spending.ts`, with no server or screen code
- **Prepaid Balances**: A prepaid pass holds money loaded in advance, a list of courses with named rates, and free rounds. Loading money is the spending; each round is a row in `usage_sessions` paid from the balance, a free round, or extra, and only extra has a cost. The balance is worked out before tax in `shared/balance.ts`, never stored
- **Weekly Free Hours**: A pay-per-use pass can include free units each week, Monday to Sunday in Ontario time, from a start day. The earliest sessions of a week use them first (`shared/free-units.ts`). Each session stores its free part, and every change to a session or to the plan works the pass's weeks out again
- **Tax**: Prices are typed before tax with a rate, 13% unless changed. Stored amounts are what was paid, tax included, next to the rate used (`shared/tax.ts`). A rate of 0 means the price already included tax, as in everything saved before tax was recorded; the spending page can add tax to the ones that were typed before tax
- **Corrections**: Details lists a pass's payments and sessions, and each can be edited; sessions can be deleted. Correcting a payment also updates the pass's cost. Tapping a line in the spending view opens the same Details, which also reaches archived passes
- **Seasons**: A name, first and last day (both included) and the activities covered. Dates and activity names decide what belongs, so a season holds no passes or payments itself. Two seasons for the same activity can't overlap
- **Logout**: Secure logout with session cleanup

# Hosting & Operations
- **Host**: Railway, one always-on service that serves the API and built frontend on `$PORT`
- **Config**: `railway.json` (build/start commands, `/health` healthcheck); env vars documented in `.env.example`
- **Schema changes**: versioned SQL files in `migrations/`, applied deliberately with `npm run db:migrate`; nothing migrates automatically on deploy. See `docs/database-changes.md`
- **Runbook**: `docs/railway-migration.md`

# External Dependencies

## Core Dependencies
- **pg**: PostgreSQL database connectivity
- **@tanstack/react-query**: Server state management and caching
- **drizzle-orm**: Type-safe database ORM with PostgreSQL dialect
- **express**: Web application framework for API endpoints
- **express-session**: Session middleware for authentication
- **connect-pg-simple**: PostgreSQL session store
- **openid-client**: OpenID Connect client for Google sign-in
- **helmet**: Security middleware for HTTP headers
- **cors**: Cross-origin resource sharing configuration
- **express-rate-limit**: Rate limiting middleware to prevent abuse
- **react**: Frontend UI framework with hooks and context
- **vite**: Build tool and development server

## UI and Styling
- **@radix-ui/***: Accessible component primitives (dialogs, dropdowns, forms)
- **tailwindcss**: Utility-first CSS framework
- **lucide-react**: Icon library for consistent iconography
- **class-variance-authority**: Component variant management
- **clsx**: Conditional CSS class utilities

## Form and Validation
- **react-hook-form**: Form state management and validation
- **@hookform/resolvers**: Form validation resolver integration
- **zod**: Schema validation for forms and API data
- **drizzle-zod**: Integration between Drizzle and Zod schemas

## Development Tools
- **vitest**: API and calculation tests, run against a real Postgres test database
- **tsx**: TypeScript execution for development
- **esbuild**: Fast JavaScript bundler for production builds
- **drizzle-kit**: Database migration and schema management
- **postcss**: CSS post-processing with Tailwind integration

## Date and Utility Libraries
- **date-fns**: Date manipulation and formatting utilities
- **wouter**: Lightweight React router for navigation