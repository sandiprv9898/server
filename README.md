# Flight Booking Backend API

A comprehensive Node.js Express backend for a flight booking system with authentication, booking management, real-time updates, and admin functionality.

## Features

- **User Management**: Registration, login, profile management, loyalty program
- **Flight Operations**: Search flights, view details, real-time status updates
- **Booking System**: Create, modify, cancel bookings with full lifecycle management
- **Real-time Updates**: Socket.IO for flight status and booking notifications
- **Admin Panel**: User management, flight management, analytics dashboard
- **Security**: JWT authentication, rate limiting, input validation
- **Caching**: Redis integration for performance optimization
- **Logging**: Comprehensive logging with Winston
- **Database**: MongoDB with Mongoose ODM

## Tech Stack

- **Runtime**: Node.js
- **Framework**: Express.js
- **Database**: MongoDB with Mongoose
- **Cache**: Redis (optional)
- **Authentication**: JWT with refresh tokens
- **Real-time**: Socket.IO
- **Validation**: Express-validator
- **Logging**: Winston
- **Security**: Helmet, CORS, bcrypt

## Prerequisites

- Node.js (v16 or higher)
- MongoDB (local or cloud instance)
- Redis (optional, for caching)

## Quick Start

### 1. Install Dependencies

```bash
cd server
npm install
```

### 2. Environment Configuration

Copy the example environment file:

```bash
cp .env.example .env
```

Update `.env` with your configuration:

```env
# Required Configuration
NODE_ENV=development
PORT=5000
MONGODB_URI=mongodb://localhost:27017/flightbooking
JWT_SECRET=your-super-secret-jwt-key
JWT_REFRESH_SECRET=your-super-secret-refresh-key
```

### 3. Database Setup

Start MongoDB and seed the database:

```bash
# Seed database with sample data
npm run seed
```

This creates:
- 1 admin user (admin@flightbook.com / admin123456)
- 20 sample users with various loyalty tiers
- 100 flights across 10 airlines and 10 airports

### 4. Start the Server

```bash
# Development mode with auto-reload
npm run dev

# Production mode
npm start
```

Server will be running at `http://localhost:5000`

## API Endpoints

### Authentication
- `POST /api/v1/auth/register` - Register new user
- `POST /api/v1/auth/login` - User login
- `POST /api/v1/auth/refresh` - Refresh access token
- `POST /api/v1/auth/logout` - Logout user
- `POST /api/v1/auth/forgot-password` - Request password reset
- `POST /api/v1/auth/reset-password` - Reset password

### Flights
- `GET /api/v1/flights/search` - Search flights
- `GET /api/v1/flights/:id` - Get flight details
- `GET /api/v1/flights/status/check` - Check flight status
- `GET /api/v1/flights/popular-routes` - Get popular routes
- `GET /api/v1/flights/airports` - Search airports

### Bookings
- `POST /api/v1/bookings` - Create new booking
- `GET /api/v1/bookings` - Get user bookings
- `GET /api/v1/bookings/:id` - Get booking details
- `PUT /api/v1/bookings/:id` - Update booking
- `POST /api/v1/bookings/:id/cancel` - Cancel booking
- `POST /api/v1/bookings/:id/checkin` - Check-in to flight
- `GET /api/v1/bookings/:id/boarding-pass` - Get boarding pass

### Users
- `GET /api/v1/users/profile` - Get user profile
- `PUT /api/v1/users/profile` - Update profile
- `PUT /api/v1/users/preferences` - Update preferences
- `GET /api/v1/users/loyalty` - Get loyalty program details
- `POST /api/v1/users/workspaces` - Create workspace
- `PUT /api/v1/users/workspaces/:id` - Update workspace
- `DELETE /api/v1/users/workspaces/:id` - Delete workspace

### Admin (Admin role required)
- `GET /api/v1/admin/dashboard` - Dashboard statistics
- `GET /api/v1/admin/users` - Manage users
- `GET /api/v1/admin/flights` - Manage flights
- `GET /api/v1/admin/bookings` - Manage bookings
- `GET /api/v1/admin/analytics` - Analytics data

## Database Schema

### User Model
- Authentication and profile information
- Loyalty program with tiers and miles
- Travel preferences and workspaces
- Security features (account locking, password reset)

### Flight Model
- Complete flight information (route, schedule, pricing)
- Aircraft and seat configuration
- Real-time status and delay tracking
- Availability management

### Booking Model
- Comprehensive booking lifecycle
- Passenger information and seat assignments
- Payment processing and refunds
- Check-in and boarding pass generation

## Real-time Features

The server uses Socket.IO for real-time updates:

### Client Events
- Join flight room: `socket.emit('join-flight', flightId)`
- Join user room: `socket.emit('join-user', userId)`

### Server Events
- Flight updates: `flightUpdate` with status changes
- Booking updates: `bookingUpdate` with booking changes

## Security Features

- JWT authentication with refresh tokens
- Rate limiting (100 requests per 15 minutes)
- Sensitive operation rate limiting
- Password hashing with bcrypt
- Input validation and sanitization
- CORS configuration
- Security headers with Helmet

## Development Commands

```bash
# Install dependencies
npm install

# Start development server
npm run dev

# Start production server
npm start

# Seed database
npm run seed

# Run tests (when implemented)
npm test

# Lint code (when implemented)
npm run lint
```

## Environment Variables

### Required
- `MONGODB_URI` - MongoDB connection string
- `JWT_SECRET` - JWT signing secret
- `JWT_REFRESH_SECRET` - Refresh token secret

### Optional
- `REDIS_URL` - Redis connection for caching
- `STRIPE_SECRET_KEY` - Stripe for payments
- `SMTP_*` - Email configuration
- `LOG_LEVEL` - Logging level (info, debug, error)

## Logging

The application uses Winston for structured logging:
- Console output in development
- File logging in production
- Error logs separate from combined logs
- Request/response logging for debugging

## Error Handling

Centralized error handling with:
- Custom error classes
- Validation error responses
- Database error handling
- Rate limiting responses
- Authentication/authorization errors

## Performance Optimizations

- Redis caching for flight searches and popular routes
- Database query optimization with indexes
- Request compression
- Rate limiting for API protection
- Connection pooling for MongoDB

## Admin Features

### Dashboard
- User registration statistics
- Booking trends and revenue
- Flight status overview
- Real-time metrics

### Management
- User account management
- Flight schedule management
- Booking status updates
- Analytics and reporting

## Sample Data

The seed script creates realistic sample data:
- 10 major airports worldwide
- 10 airlines with different service levels
- 100 flights with varied routes and pricing
- 20 users with different loyalty tiers
- Admin user for management access

## API Documentation

For detailed API documentation with request/response examples, refer to the generated documentation or use tools like Postman with the provided collection.

## Troubleshooting

### Common Issues

1. **MongoDB Connection Failed**
   - Ensure MongoDB is running
   - Check connection string in `.env`
   - Verify network connectivity

2. **JWT Token Errors**
   - Verify JWT secrets are set
   - Check token expiration settings
   - Ensure proper token format

3. **Rate Limiting Issues**
   - Check rate limit configuration
   - Clear Redis cache if needed
   - Verify IP whitelisting

4. **Socket.IO Connection Issues**
   - Check CORS configuration
   - Verify client connection code
   - Check firewall settings

## Contributing

1. Fork the repository
2. Create feature branch
3. Commit changes
4. Push to branch
5. Create Pull Request

## License

This project is licensed under the MIT License.