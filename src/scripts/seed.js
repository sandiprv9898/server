require('dotenv').config();
const mongoose = require('mongoose');
const User = require('../models/User');
const Flight = require('../models/Flight');
const Booking = require('../models/Booking');
const logger = require('../config/logger');

// Connect to database
const connectDB = async () => {
  try {
    await mongoose.connect(process.env.MONGODB_URI, {
      useNewUrlParser: true,
      useUnifiedTopology: true,
    });
    logger.info('MongoDB connected for seeding');
  } catch (error) {
    logger.error('Database connection failed:', error);
    process.exit(1);
  }
};

// Admin user data
const adminUser = {
  firstName: 'Admin',
  lastName: 'User',
  email: process.env.ADMIN_EMAIL || 'admin@flightbook.com',
  password: process.env.ADMIN_PASSWORD || 'admin123456',
  role: 'admin',
  isVerified: true,
  phone: '+1234567890',
  loyaltyProgram: {
    tier: 'diamond',
    miles: 150000,
    upgradesAvailable: 10
  }
};

// Sample airlines
const airlines = [
  { code: 'BA', name: 'British Airways', logo: 'https://example.com/ba-logo.png' },
  { code: 'AA', name: 'American Airlines', logo: 'https://example.com/aa-logo.png' },
  { code: 'DL', name: 'Delta Air Lines', logo: 'https://example.com/dl-logo.png' },
  { code: 'UA', name: 'United Airlines', logo: 'https://example.com/ua-logo.png' },
  { code: 'LH', name: 'Lufthansa', logo: 'https://example.com/lh-logo.png' },
  { code: 'AF', name: 'Air France', logo: 'https://example.com/af-logo.png' },
  { code: 'EK', name: 'Emirates', logo: 'https://example.com/ek-logo.png' },
  { code: 'QR', name: 'Qatar Airways', logo: 'https://example.com/qr-logo.png' },
  { code: 'VS', name: 'Virgin Atlantic', logo: 'https://example.com/vs-logo.png' },
  { code: 'JL', name: 'Japan Airlines', logo: 'https://example.com/jl-logo.png' }
];

// Sample airports
const airports = [
  { code: 'JFK', name: 'John F. Kennedy International Airport', city: 'New York', country: 'USA', timezone: 'America/New_York' },
  { code: 'LHR', name: 'Heathrow Airport', city: 'London', country: 'UK', timezone: 'Europe/London' },
  { code: 'LAX', name: 'Los Angeles International Airport', city: 'Los Angeles', country: 'USA', timezone: 'America/Los_Angeles' },
  { code: 'DXB', name: 'Dubai International Airport', city: 'Dubai', country: 'UAE', timezone: 'Asia/Dubai' },
  { code: 'NRT', name: 'Narita International Airport', city: 'Tokyo', country: 'Japan', timezone: 'Asia/Tokyo' },
  { code: 'CDG', name: 'Charles de Gaulle Airport', city: 'Paris', country: 'France', timezone: 'Europe/Paris' },
  { code: 'FRA', name: 'Frankfurt Airport', city: 'Frankfurt', country: 'Germany', timezone: 'Europe/Berlin' },
  { code: 'SIN', name: 'Changi Airport', city: 'Singapore', country: 'Singapore', timezone: 'Asia/Singapore' },
  { code: 'SYD', name: 'Sydney Kingsford Smith Airport', city: 'Sydney', country: 'Australia', timezone: 'Australia/Sydney' },
  { code: 'YYZ', name: 'Toronto Pearson International Airport', city: 'Toronto', country: 'Canada', timezone: 'America/Toronto' }
];

// Generate random flight data
const generateFlights = () => {
  const flights = [];
  const today = new Date();
  
  for (let i = 0; i < 100; i++) {
    const airline = airlines[Math.floor(Math.random() * airlines.length)];
    const origin = airports[Math.floor(Math.random() * airports.length)];
    let destination = airports[Math.floor(Math.random() * airports.length)];
    
    // Ensure origin and destination are different
    while (destination.code === origin.code) {
      destination = airports[Math.floor(Math.random() * airports.length)];
    }
    
    const departureDate = new Date(today.getTime() + Math.random() * 90 * 24 * 60 * 60 * 1000); // Next 90 days
    const flightDurationHours = Math.floor(Math.random() * 15) + 1; // 1-15 hours
    const flightDurationMinutes = Math.floor(Math.random() * 60);
    const arrivalDate = new Date(departureDate.getTime() + (flightDurationHours * 60 + flightDurationMinutes) * 60 * 1000);
    
    const flightNumber = `${airline.code}${Math.floor(Math.random() * 9000) + 1000}`;
    
    const economyPrice = Math.floor(Math.random() * 1000) + 200; // $200-1200
    const premiumPrice = Math.floor(economyPrice * 1.5);
    const businessPrice = Math.floor(economyPrice * 3);
    
    flights.push({
      flightNumber,
      airline,
      aircraft: {
        model: ['Boeing 777-300ER', 'Airbus A350-900', 'Boeing 787-9', 'Airbus A380'][Math.floor(Math.random() * 4)],
        registration: `${airline.code}-${Math.random().toString(36).substring(2, 7).toUpperCase()}`,
        totalSeats: 300,
        seatConfiguration: {
          business: { rows: 8, seatsPerRow: 6, totalSeats: 48 },
          premium: { rows: 6, seatsPerRow: 8, totalSeats: 48 },
          economy: { rows: 30, seatsPerRow: 9, totalSeats: 204 }
        }
      },
      route: {
        origin,
        destination,
        distance: Math.floor(Math.random() * 8000) + 500, // 500-8500 km
        duration: {
          hours: flightDurationHours,
          minutes: flightDurationMinutes
        }
      },
      schedule: {
        departure: {
          date: departureDate,
          time: `${String(departureDate.getHours()).padStart(2, '0')}:${String(departureDate.getMinutes()).padStart(2, '0')}`,
          terminal: `T${Math.floor(Math.random() * 4) + 1}`
        },
        arrival: {
          date: arrivalDate,
          time: `${String(arrivalDate.getHours()).padStart(2, '0')}:${String(arrivalDate.getMinutes()).padStart(2, '0')}`,
          terminal: `T${Math.floor(Math.random() * 4) + 1}`
        },
        frequency: 'daily',
        daysOfWeek: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
      },
      pricing: {
        baseFare: {
          economy: economyPrice,
          premium: premiumPrice,
          business: businessPrice
        },
        taxes: Math.floor(economyPrice * 0.15),
        fees: 50,
        currency: 'USD'
      },
      status: ['scheduled', 'boarding', 'departed', 'in-flight', 'arrived'][Math.floor(Math.random() * 5)],
      amenities: ['wifi', 'entertainment', 'meals', 'beverages'].filter(() => Math.random() > 0.5),
      isActive: true
    });
  }
  
  return flights;
};

// Sample users
const generateUsers = () => {
  const users = [];
  const firstNames = ['John', 'Jane', 'Mike', 'Sarah', 'David', 'Emily', 'Chris', 'Lisa', 'Mark', 'Anna'];
  const lastNames = ['Smith', 'Johnson', 'Williams', 'Brown', 'Jones', 'Garcia', 'Miller', 'Davis', 'Rodriguez', 'Martinez'];
  
  for (let i = 0; i < 20; i++) {
    const firstName = firstNames[Math.floor(Math.random() * firstNames.length)];
    const lastName = lastNames[Math.floor(Math.random() * lastNames.length)];
    const email = `${firstName.toLowerCase()}.${lastName.toLowerCase()}${i}@example.com`;
    
    users.push({
      firstName,
      lastName,
      email,
      password: 'password123',
      phone: `+1${Math.floor(Math.random() * 9000000000) + 1000000000}`,
      isVerified: Math.random() > 0.3, // 70% verified
      loyaltyProgram: {
        tier: ['silver', 'gold', 'platinum', 'diamond'][Math.floor(Math.random() * 4)],
        miles: Math.floor(Math.random() * 100000),
        upgradesAvailable: Math.floor(Math.random() * 5)
      },
      preferences: {
        seatPreference: ['window', 'aisle', 'any'][Math.floor(Math.random() * 3)],
        mealPreference: ['regular', 'vegetarian', 'vegan'][Math.floor(Math.random() * 3)]
      }
    });
  }
  
  return users;
};

// Seed function
const seedDatabase = async () => {
  try {
    await connectDB();
    
    logger.info('Starting database seeding...');
    
    // Clear existing data
    await User.deleteMany({});
    await Flight.deleteMany({});
    await Booking.deleteMany({});
    
    logger.info('Cleared existing data');
    
    // Create admin user
    const admin = new User(adminUser);
    await admin.save();
    logger.info('Admin user created');
    
    // Create sample users
    const users = generateUsers();
    const createdUsers = await User.insertMany(users);
    logger.info(`${createdUsers.length} sample users created`);
    
    // Create sample flights
    const flights = generateFlights();
    const createdFlights = await Flight.insertMany(flights);
    logger.info(`${createdFlights.length} sample flights created`);
    
    logger.info('Database seeding completed successfully');
    
    // Display summary
    console.log('\n📊 Seeding Summary:');
    console.log(`👤 Users: ${createdUsers.length + 1} (including 1 admin)`);
    console.log(`✈️  Flights: ${createdFlights.length}`);
    console.log(`🏢 Airlines: ${airlines.length}`);
    console.log(`🏫 Airports: ${airports.length}`);
    console.log('\n🔐 Admin Credentials:');
    console.log(`Email: ${adminUser.email}`);
    console.log(`Password: ${adminUser.password}`);
    console.log('\n🚀 Server can now be started with: npm run dev');
    
  } catch (error) {
    logger.error('Seeding failed:', error);
  } finally {
    await mongoose.connection.close();
    logger.info('Database connection closed');
  }
};

// Run seeding if this file is executed directly
if (require.main === module) {
  seedDatabase();
}

module.exports = { seedDatabase };