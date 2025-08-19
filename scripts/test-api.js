#!/usr/bin/env node

/**
 * FlightBook API Testing Script
 * Demonstrates all API endpoints with sample requests
 */

const axios = require('axios');

const API_BASE = 'http://localhost:5000/api/v1';

class APITester {
  constructor() {
    this.token = null;
    this.userId = null;
    this.bookingId = null;
    this.flightId = null;
  }

  async makeRequest(method, url, data = null, headers = {}) {
    try {
      const config = {
        method,
        url: `${API_BASE}${url}`,
        headers: {
          'Content-Type': 'application/json',
          ...headers
        }
      };

      if (data) config.data = data;
      if (this.token) config.headers['Authorization'] = `Bearer ${this.token}`;

      const response = await axios(config);
      return { success: true, data: response.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || error.message,
        status: error.response?.status
      };
    }
  }

  log(message, data = null) {
    console.log(`\n🔍 ${message}`);
    if (data) {
      console.log(JSON.stringify(data, null, 2));
    }
  }

  logError(message, error) {
    console.log(`\n❌ ${message}`);
    console.log(`Error: ${error}`);
  }

  logSuccess(message, data = null) {
    console.log(`\n✅ ${message}`);
    if (data) {
      console.log(JSON.stringify(data, null, 2));
    }
  }

  async testHealthCheck() {
    this.log('Testing Health Check...');
    const result = await this.makeRequest('GET', '../health');
    
    if (result.success) {
      this.logSuccess('Health check passed', result.data);
    } else {
      this.logError('Health check failed', result.error);
    }
  }

  async testUserRegistration() {
    this.log('Testing User Registration...');
    
    const userData = {
      firstName: 'John',
      lastName: 'Doe',
      email: `test.user.${Date.now()}@example.com`,
      password: 'TestPassword123!',
      phone: '+1234567890'
    };

    const result = await this.makeRequest('POST', '/auth/register', userData);
    
    if (result.success) {
      this.logSuccess('User registration successful', result.data);
      this.token = result.data.data.token;
      this.userId = result.data.data.user._id;
    } else {
      this.logError('User registration failed', result.error);
    }
  }

  async testUserLogin() {
    this.log('Testing User Login (with admin credentials)...');
    
    const loginData = {
      email: 'admin@flightbook.com',
      password: 'admin123456'
    };

    const result = await this.makeRequest('POST', '/auth/login', loginData);
    
    if (result.success) {
      this.logSuccess('User login successful', result.data);
      this.token = result.data.data.token;
      this.userId = result.data.data.user._id;
    } else {
      this.logError('User login failed', result.error);
    }
  }

  async testFlightSearch() {
    this.log('Testing Flight Search...');
    
    const searchParams = new URLSearchParams({
      origin: 'JFK',
      destination: 'LAX',
      departureDate: '2024-12-25',
      passengers: '2',
      cabinClass: 'economy'
    });

    const result = await this.makeRequest('GET', `/flights/search?${searchParams}`);
    
    if (result.success) {
      this.logSuccess('Flight search successful', {
        totalResults: result.data.data.pagination.totalResults,
        outboundFlights: result.data.data.outbound.length,
        returnFlights: result.data.data.return.length
      });
      
      if (result.data.data.outbound.length > 0) {
        this.flightId = result.data.data.outbound[0]._id;
        this.log('First flight details:', result.data.data.outbound[0]);
      }
    } else {
      this.logError('Flight search failed', result.error);
    }
  }

  async testFlightStatus() {
    this.log('Testing Flight Status Check...');
    
    const result = await this.makeRequest('GET', '/flights/status/check?flightNumber=BA101&date=2024-12-25');
    
    if (result.success) {
      this.logSuccess('Flight status check successful', result.data);
    } else {
      this.logError('Flight status check failed', result.error);
    }
  }

  async testPopularRoutes() {
    this.log('Testing Popular Routes...');
    
    const result = await this.makeRequest('GET', '/flights/popular-routes?limit=5');
    
    if (result.success) {
      this.logSuccess('Popular routes retrieved', result.data);
    } else {
      this.logError('Popular routes failed', result.error);
    }
  }

  async testAirportSearch() {
    this.log('Testing Airport Search...');
    
    const result = await this.makeRequest('GET', '/flights/airports?q=new&limit=5');
    
    if (result.success) {
      this.logSuccess('Airport search successful', result.data);
    } else {
      this.logError('Airport search failed', result.error);
    }
  }

  async testCreateBooking() {
    if (!this.flightId) {
      this.logError('Create booking failed', 'No flight ID available from search');
      return;
    }

    this.log('Testing Create Booking...');
    
    const bookingData = {
      flight: this.flightId,
      passengers: [
        {
          firstName: 'John',
          lastName: 'Doe',
          dateOfBirth: '1990-01-01',
          passportNumber: 'A12345678',
          passportExpiry: '2030-01-01',
          nationality: 'US'
        },
        {
          firstName: 'Jane',
          lastName: 'Doe',
          dateOfBirth: '1992-05-15',
          passportNumber: 'B87654321',
          passportExpiry: '2029-05-15',
          nationality: 'US'
        }
      ],
      contactInfo: {
        email: 'john.doe@example.com',
        phone: '+1234567890'
      },
      seats: [
        {
          seatNumber: '12A',
          cabinClass: 'economy',
          price: 50
        },
        {
          seatNumber: '12B',
          cabinClass: 'economy',
          price: 50
        }
      ],
      extras: [
        {
          type: 'baggage',
          description: 'Extra baggage 23kg',
          price: 75,
          quantity: 2
        }
      ]
    };

    const result = await this.makeRequest('POST', '/bookings', bookingData);
    
    if (result.success) {
      this.logSuccess('Booking creation successful', result.data);
      this.bookingId = result.data.data.booking._id;
    } else {
      this.logError('Booking creation failed', result.error);
    }
  }

  async testGetBookings() {
    this.log('Testing Get User Bookings...');
    
    const result = await this.makeRequest('GET', '/bookings');
    
    if (result.success) {
      this.logSuccess('Get bookings successful', {
        totalBookings: result.data.data.pagination.totalResults,
        bookingsReturned: result.data.data.bookings.length
      });
    } else {
      this.logError('Get bookings failed', result.error);
    }
  }

  async testGetBookingDetails() {
    if (!this.bookingId) {
      this.logError('Get booking details failed', 'No booking ID available');
      return;
    }

    this.log('Testing Get Booking Details...');
    
    const result = await this.makeRequest('GET', `/bookings/${this.bookingId}`);
    
    if (result.success) {
      this.logSuccess('Get booking details successful', result.data);
    } else {
      this.logError('Get booking details failed', result.error);
    }
  }

  async testUserProfile() {
    this.log('Testing Get User Profile...');
    
    const result = await this.makeRequest('GET', '/users/profile');
    
    if (result.success) {
      this.logSuccess('Get profile successful', result.data);
    } else {
      this.logError('Get profile failed', result.error);
    }
  }

  async testLoyaltyProgram() {
    this.log('Testing Get Loyalty Program...');
    
    const result = await this.makeRequest('GET', '/users/loyalty');
    
    if (result.success) {
      this.logSuccess('Get loyalty program successful', result.data);
    } else {
      this.logError('Get loyalty program failed', result.error);
    }
  }

  async testAdminDashboard() {
    this.log('Testing Admin Dashboard...');
    
    const result = await this.makeRequest('GET', '/admin/dashboard');
    
    if (result.success) {
      this.logSuccess('Admin dashboard successful', result.data);
    } else {
      this.logError('Admin dashboard failed', result.error);
    }
  }

  async testAdminAnalytics() {
    this.log('Testing Admin Analytics...');
    
    const result = await this.makeRequest('GET', '/admin/analytics?period=30d');
    
    if (result.success) {
      this.logSuccess('Admin analytics successful', result.data);
    } else {
      this.logError('Admin analytics failed', result.error);
    }
  }

  async runAllTests() {
    console.log('🚀 Starting FlightBook API Tests...\n');
    console.log('=' .repeat(50));

    // Health and basic tests
    await this.testHealthCheck();
    
    // Authentication tests
    await this.testUserRegistration();
    await this.testUserLogin();
    
    // Flight-related tests
    await this.testFlightSearch();
    await this.testFlightStatus();
    await this.testPopularRoutes();
    await this.testAirportSearch();
    
    // Booking tests
    await this.testCreateBooking();
    await this.testGetBookings();
    await this.testGetBookingDetails();
    
    // User profile tests
    await this.testUserProfile();
    await this.testLoyaltyProgram();
    
    // Admin tests
    await this.testAdminDashboard();
    await this.testAdminAnalytics();

    console.log('\n' + '=' .repeat(50));
    console.log('🏁 API Testing Complete!');
    console.log('\nNote: Some tests may fail if:');
    console.log('- Server is not running on localhost:5000');
    console.log('- Database is not seeded with sample data');
    console.log('- Redis is not available (some caching features)');
  }
}

// Run the tests
const tester = new APITester();
tester.runAllTests().catch(console.error);