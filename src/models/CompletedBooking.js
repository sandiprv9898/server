const mongoose = require('mongoose');

const completedBookingSchema = new mongoose.Schema({
  bookingId: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  bookingReference: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null // Allow anonymous bookings
  },
  sessionId: {
    type: String,
    ref: 'BookingSession'
  },
  flight: {
    flightId: String,
    airline: String,
    flightNumber: String,
    origin: {
      code: String,
      city: String
    },
    destination: {
      code: String,
      city: String
    },
    departure: {
      time: String,
      date: String
    },
    arrival: {
      time: String,
      date: String
    },
    duration: String,
    price: Number
  },
  returnFlight: {
    flightId: String,
    airline: String,
    flightNumber: String,
    origin: {
      code: String,
      city: String
    },
    destination: {
      code: String,
      city: String
    },
    departure: {
      time: String,
      date: String
    },
    arrival: {
      time: String,
      date: String
    },
    duration: String,
    price: Number
  },
  seats: [{
    seatId: String,
    seatNumber: String,
    section: String,
    price: Number,
    isWindow: Boolean,
    isAisle: Boolean,
    passengerId: Number
  }],
  passengers: [{
    id: Number,
    type: String,
    title: String,
    firstName: String,
    lastName: String,
    dateOfBirth: String,
    gender: String,
    nationality: String,
    passportNumber: String,
    passportExpiry: String,
    specialRequests: [String],
    frequentFlyer: {
      program: String,
      number: String
    }
  }],
  contact: {
    email: String,
    phone: String,
    emergencyContact: {
      name: String,
      phone: String,
      relationship: String
    }
  },
  payment: {
    method: String,
    cardLast4: String,
    cardBrand: String,
    billingAddress: {
      street: String,
      city: String,
      state: String,
      zipCode: String,
      country: String
    }
  },
  extras: {
    meals: [{
      name: String,
      price: Number,
      description: String
    }],
    baggage: [{
      type: String,
      weight: String,
      price: Number
    }],
    insurance: Boolean,
    lounge: Boolean,
    fastTrack: Boolean,
    wifi: Boolean
  },
  pricing: {
    baseFare: Number,
    seats: Number,
    extras: Number,
    taxes: Number,
    discount: Number,
    total: Number,
    currency: {
      type: String,
      default: 'USD'
    }
  },
  promoCode: String,
  appliedDiscount: Number,
  status: {
    type: String,
    enum: ['confirmed', 'cancelled', 'refunded', 'completed'],
    default: 'confirmed'
  },
  tickets: [{
    ticketNumber: String,
    passenger: {
      type: mongoose.Schema.Types.Mixed
    },
    seat: {
      type: mongoose.Schema.Types.Mixed
    },
    barcode: String,
    qrCode: String
  }],
  paymentIntentId: String, // For Stripe integration
  refundId: String,
  checkedIn: {
    type: Boolean,
    default: false
  },
  checkedInAt: Date,
  confirmedAt: {
    type: Date,
    default: Date.now
  },
  cancelledAt: Date,
  refundedAt: Date,
  metadata: {
    userAgent: String,
    ipAddress: String,
    referrer: String,
    language: String
  }
}, {
  timestamps: true
});

// Indexes for efficient queries
completedBookingSchema.index({ bookingReference: 1 });
completedBookingSchema.index({ userId: 1, createdAt: -1 });
completedBookingSchema.index({ 'flight.flightNumber': 1 });
completedBookingSchema.index({ status: 1, createdAt: -1 });
completedBookingSchema.index({ confirmedAt: -1 });

// Methods
completedBookingSchema.methods.canCancel = function() {
  if (this.status !== 'confirmed') return false;
  
  // Can cancel up to 24 hours before departure
  const departureDate = new Date(`${this.flight.departure.date} ${this.flight.departure.time}`);
  const now = new Date();
  const hoursUntilDeparture = (departureDate - now) / (1000 * 60 * 60);
  
  return hoursUntilDeparture > 24;
};

completedBookingSchema.methods.canCheckIn = function() {
  if (this.status !== 'confirmed' || this.checkedIn) return false;
  
  // Can check in 24 hours before departure
  const departureDate = new Date(`${this.flight.departure.date} ${this.flight.departure.time}`);
  const now = new Date();
  const hoursUntilDeparture = (departureDate - now) / (1000 * 60 * 60);
  
  return hoursUntilDeparture <= 24 && hoursUntilDeparture > 0;
};

// Statics
completedBookingSchema.statics.findByReference = function(bookingReference) {
  return this.findOne({ bookingReference });
};

completedBookingSchema.statics.findUserBookings = function(userId, limit = 20) {
  return this.find({ userId })
    .sort({ createdAt: -1 })
    .limit(limit);
};

module.exports = mongoose.model('CompletedBooking', completedBookingSchema);