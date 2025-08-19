#!/bin/bash

# FlightBook API Startup Script
# This script handles environment setup, database seeding, and server startup

set -e

echo "🚀 Starting FlightBook API Server..."

# Check if .env file exists
if [ ! -f .env ]; then
    echo "⚠️  .env file not found. Creating from example..."
    cp .env.example .env
    echo "✅ Created .env file. Please update it with your configuration."
    echo "📝 Edit the .env file with your MongoDB URI and other settings."
fi

# Check if NODE_ENV is set
if [ -z "$NODE_ENV" ]; then
    export NODE_ENV=development
    echo "🔧 NODE_ENV not set, defaulting to development"
fi

# Install dependencies if node_modules doesn't exist
if [ ! -d node_modules ]; then
    echo "📦 Installing dependencies..."
    npm install
fi

# Create necessary directories
mkdir -p logs uploads

# Check if we should seed the database
if [ "$SEED_DATABASE" = "true" ] || [ "$1" = "--seed" ]; then
    echo "🌱 Seeding database..."
    npm run seed
fi

# Start the server
echo "🎯 Starting server in $NODE_ENV mode..."

if [ "$NODE_ENV" = "development" ]; then
    npm run dev
else
    npm start
fi