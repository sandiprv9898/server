const mongoose = require('mongoose');

const flightSchema = new mongoose.Schema({
  flightNumber: {
    type: String,
    required: [true, 'Flight number is required'],
    trim: true,
    uppercase: true,
    match: [/^[A-Z]{2}\d{1,4}$/, 'Invalid flight number format (e.g., BA178)']
  },
  airline: {
    code: {
      type: String,
      required: [true, 'Airline code is required'],
      trim: true,
      uppercase: true,
      length: [2, 'Airline code must be 2 characters']
    },
    name: {
      type: String,
      required: [true, 'Airline name is required'],
      trim: true
    },
    logo: String
  },
  aircraft: {
    model: {
      type: String,
      required: [true, 'Aircraft model is required'],
      trim: true
    },
    registration: String,
    totalSeats: {
      type: Number,
      required: [true, 'Total seats is required'],
      min: [1, 'Total seats must be at least 1']
    },
    seatConfiguration: {
      business: {
        rows: { type: Number, default: 0 },
        seatsPerRow: { type: Number, default: 0 },
        totalSeats: { type: Number, default: 0 }
      },
      premium: {
        rows: { type: Number, default: 0 },
        seatsPerRow: { type: Number, default: 0 },
        totalSeats: { type: Number, default: 0 }
      },
      economy: {
        rows: { type: Number, default: 0 },
        seatsPerRow: { type: Number, default: 0 },
        totalSeats: { type: Number, default: 0 }
      }
    }
  },
  route: {
    origin: {
      code: {
        type: String,
        required: [true, 'Origin airport code is required'],
        trim: true,
        uppercase: true,
        length: [3, 'Airport code must be 3 characters']
      },
      name: {
        type: String,
        required: [true, 'Origin airport name is required'],
        trim: true
      },
      city: {
        type: String,
        required: [true, 'Origin city is required'],
        trim: true
      },
      country: {
        type: String,
        required: [true, 'Origin country is required'],
        trim: true
      },
      terminal: String,
      timezone: {
        type: String,
        default: 'UTC'
      }
    },
    destination: {
      code: {
        type: String,
        required: [true, 'Destination airport code is required'],
        trim: true,
        uppercase: true,
        length: [3, 'Airport code must be 3 characters']
      },
      name: {
        type: String,
        required: [true, 'Destination airport name is required'],
        trim: true
      },
      city: {
        type: String,
        required: [true, 'Destination city is required'],
        trim: true
      },
      country: {
        type: String,
        required: [true, 'Destination country is required'],
        trim: true
      },
      terminal: String,
      timezone: {
        type: String,
        default: 'UTC'
      }
    },
    distance: {
      type: Number,
      min: [0, 'Distance cannot be negative']
    },
    duration: {
      hours: {
        type: Number,
        required: [true, 'Flight duration hours is required'],
        min: [0, 'Duration hours cannot be negative']
      },
      minutes: {
        type: Number,
        required: [true, 'Flight duration minutes is required'],
        min: [0, 'Duration minutes cannot be negative'],
        max: [59, 'Duration minutes cannot exceed 59']
      }
    }
  },
  schedule: {
    departure: {
      date: {
        type: Date,
        required: [true, 'Departure date is required']
      },
      time: {
        type: String,
        required: [true, 'Departure time is required'],
        match: [/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/, 'Invalid time format (HH:MM)']
      },
      gate: String,
      terminal: String
    },
    arrival: {
      date: {
        type: Date,
        required: [true, 'Arrival date is required']
      },
      time: {
        type: String,
        required: [true, 'Arrival time is required'],
        match: [/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/, 'Invalid time format (HH:MM)']
      },
      gate: String,
      terminal: String
    },
    frequency: {
      type: String,
      enum: ['daily', 'weekly', 'monthly', 'seasonal', 'charter'],
      default: 'daily'
    },
    daysOfWeek: [{
      type: String,
      enum: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
    }]
  },
  pricing: {
    baseFare: {
      business: {
        type: Number,
        min: [0, 'Business fare cannot be negative']
      },
      premium: {
        type: Number,
        min: [0, 'Premium fare cannot be negative']
      },
      economy: {
        type: Number,
        required: [true, 'Economy fare is required'],
        min: [0, 'Economy fare cannot be negative']
      }
    },
    taxes: {
      type: Number,
      default: 0,
      min: [0, 'Taxes cannot be negative']
    },
    fees: {
      type: Number,
      default: 0,
      min: [0, 'Fees cannot be negative']
    },
    currency: {
      type: String,
      default: 'USD',
      uppercase: true,
      length: [3, 'Currency code must be 3 characters']
    }
  },
  status: {
    type: String,
    enum: ['scheduled', 'boarding', 'departed', 'in-flight', 'delayed', 'cancelled', 'arrived'],
    default: 'scheduled'
  },
  delays: [{
    reason: {
      type: String,
      required: true,
      enum: ['weather', 'mechanical', 'air-traffic', 'crew', 'security', 'other']
    },
    minutes: {
      type: Number,
      required: true,
      min: [1, 'Delay must be at least 1 minute']
    },
    description: String,
    timestamp: {
      type: Date,
      default: Date.now
    }
  }],
  amenities: [{
    type: String,
    enum: ['wifi', 'entertainment', 'meals', 'beverages', 'power-outlets', 'extra-legroom']
  }],
  bookings: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Booking'
  }],
  availableSeats: {
    business: {
      type: Number,
      default: 0,
      min: [0, 'Available business seats cannot be negative']
    },
    premium: {
      type: Number,
      default: 0,
      min: [0, 'Available premium seats cannot be negative']
    },
    economy: {
      type: Number,
      default: 0,
      min: [0, 'Available economy seats cannot be negative']
    }
  },
  operatedBy: {
    type: String,
    trim: true
  },
  codeShare: [{
    airline: String,
    flightNumber: String
  }],
  weatherConditions: {
    origin: {
      condition: String,
      temperature: Number,
      visibility: Number,
      windSpeed: Number
    },
    destination: {
      condition: String,
      temperature: Number,
      visibility: Number,
      windSpeed: Number
    }
  },
  isActive: {
    type: Boolean,
    default: true
  }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// Virtual for formatted flight number
flightSchema.virtual('formattedFlightNumber').get(function() {
  return `${this.airline.code}${this.flightNumber.replace(this.airline.code, '')}`;
});

// Virtual for total flight duration in minutes
flightSchema.virtual('totalDurationMinutes').get(function() {
  return (this.route.duration.hours * 60) + this.route.duration.minutes;
});

// Virtual for formatted duration
flightSchema.virtual('formattedDuration').get(function() {
  const hours = this.route.duration.hours;
  const minutes = this.route.duration.minutes;
  return `${hours}h ${minutes}m`;
});

// Virtual for route string
flightSchema.virtual('routeString').get(function() {
  return `${this.route.origin.code}-${this.route.destination.code}`;
});

// Virtual for total available seats
flightSchema.virtual('totalAvailableSeats').get(function() {
  return this.availableSeats.business + this.availableSeats.premium + this.availableSeats.economy;
});

// Virtual for total delay minutes
flightSchema.virtual('totalDelayMinutes').get(function() {
  return this.delays.reduce((total, delay) => total + delay.minutes, 0);
});

// Indexes
flightSchema.index({ flightNumber: 1, 'schedule.departure.date': 1 });
flightSchema.index({ 'route.origin.code': 1, 'route.destination.code': 1 });
flightSchema.index({ 'schedule.departure.date': 1 });
flightSchema.index({ 'airline.code': 1 });
flightSchema.index({ status: 1 });
flightSchema.index({ isActive: 1 });
flightSchema.index({ 'schedule.departure.date': 1, 'route.origin.code': 1, 'route.destination.code': 1 });

// Pre-save middleware to calculate available seats
flightSchema.pre('save', function(next) {
  if (this.isNew) {
    this.availableSeats.business = this.aircraft.seatConfiguration.business.totalSeats;
    this.availableSeats.premium = this.aircraft.seatConfiguration.premium.totalSeats;
    this.availableSeats.economy = this.aircraft.seatConfiguration.economy.totalSeats;
  }
  next();
});

// Method to check if flight is full
flightSchema.methods.isFull = function() {
  return this.totalAvailableSeats === 0;
};

// Method to get flight status with delays
flightSchema.methods.getStatusWithDelay = function() {
  if (this.totalDelayMinutes > 0) {
    return {
      status: 'delayed',
      delay: this.totalDelayMinutes,
      originalStatus: this.status
    };
  }
  return { status: this.status };
};

// Method to update seat availability
flightSchema.methods.updateSeatAvailability = function(cabinClass, seatsToDeduct) {
  if (this.availableSeats[cabinClass] >= seatsToDeduct) {
    this.availableSeats[cabinClass] -= seatsToDeduct;
    return true;
  }
  return false;
};

// Static method to search flights
flightSchema.statics.searchFlights = function(searchCriteria) {
  const {
    origin,
    destination,
    departureDate,
    returnDate,
    passengers,
    cabinClass
  } = searchCriteria;

  const query = {
    'route.origin.code': origin.toUpperCase(),
    'route.destination.code': destination.toUpperCase(),
    'schedule.departure.date': {
      $gte: new Date(departureDate),
      $lt: new Date(new Date(departureDate).getTime() + 24 * 60 * 60 * 1000)
    },
    isActive: true,
    [`availableSeats.${cabinClass}`]: { $gte: passengers }
  };

  return this.find(query)
    .sort({ 'schedule.departure.time': 1, 'pricing.baseFare.economy': 1 })
    .populate('bookings', 'bookingReference status');
};

module.exports = mongoose.model('Flight', flightSchema);