# Urban Barbershop

A full-stack barbershop booking application built as a personal project to practice modern frontend and backend development.

The app allows customers to create an account, view available appointment times, book a barber and service, and track their bookings. Barbers have their own dashboard where they can review, accept, or decline appointment requests and manage their schedule.

## Features

- Responsive barbershop website
- Customer registration and login
- Appointment booking with available time slots
- Customer booking history and status tracking
- Customer booking cancellation (up to 2 hours before the appointment)
- Barber dashboard for managing appointments, with cancellation notices and barber-side cancellation
- Unanswered requests expire automatically at their start time
- Barber days off, holidays and breaks that customers cannot book
- Weekly working hours per barber; the shop is closed on Sundays
- Role-based access for customers and barbers
- Interactive Mapbox location section
- PostgreSQL database with Prisma ORM
- Backend validation and booking conflict protection

## Tech Stack

**Frontend**
- React
- TypeScript
- Vite
- Tailwind CSS
- React Router
- Mapbox GL JS

**Backend**
- Node.js
- Express
- TypeScript
- Prisma ORM
- PostgreSQL
- Zod

## Project Structure

```text
BarbershopWebsite/
├── frontend/   # React frontend
├── backend/    # Express API and Prisma database layer
└── README.md
```

## Running Locally

### Backend

```bash
cd backend
npm install
npm run db:generate
npm run db:deploy
npm run dev
```

Create a `.env` file with:

```env
DATABASE_URL=your_postgresql_connection_string
AUTH_SECRET=replace_with_a_random_secret
FRONTEND_URL=http://localhost:5173
PORT=3000
```

Generate a strong secret with `openssl rand -base64 48` and use the output for `AUTH_SECRET`.

### Frontend

```bash
cd frontend
npm install
npm run dev
```

Create a `.env.local` file with:

```env
VITE_API_URL=http://localhost:3000
VITE_MAPBOX_ACCESS_TOKEN=your_mapbox_token
```

## What I Practiced

This project gave me hands-on experience with building and connecting a complete web application, including responsive UI development, authentication, REST APIs, database design, role-based functionality, form validation, deployment configuration, and frontend/backend integration.
