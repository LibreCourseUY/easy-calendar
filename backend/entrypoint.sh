#!/bin/sh
set -e

mkdir -p data

# Run migrations
export DBWARDEN_CONFIG_MODULE=database
export PYTHONPATH=.
dbwarden migrate --verbose

# Start application
exec uvicorn main:app --host 0.0.0.0 --port 8000
